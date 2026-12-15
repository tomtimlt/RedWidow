# Image du serveur web RedWidow (ADR 0057). Linux amd64 et arm64.
# AVERTISSEMENT : le conteneur tourne en root et reçoit le socket Docker de l'hôte, ce qui équivaut à un accès
# root à l'hôte. Ce n'est pas une frontière de sécurité : voir SECURITY.md et docs/docker.md.

# ---- Étape de construction ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS build
WORKDIR /app
# pnpm à la version fixée par le dépôt (champ packageManager de package.json).
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile \
    && pnpm build \
    # Moteur : bundle avec l'empreinte du binaire claude injectée (même mécanique que le VSIX), et bin/claude
    # tiré du paquet optionnel du SDK pour l'architecture de construction (linux-x64 ou linux-arm64).
    && node scripts/docker-prepare.mjs \
    # Retrait des dépendances de développement et des binaires optionnels inutiles à l'exécution
    # (`pnpm prune` ne traite pas les paquets du workspace : on réinstalle en production seule).
    && CI=true pnpm install --prod --frozen-lockfile --no-optional --ignore-scripts

# ---- Étape d'exécution -------------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runtime
# Client Docker seul (binaire statique), sans démon : le moteur lance `docker` contre le socket de l'hôte.
COPY --from=docker:28-cli /usr/local/bin/docker /usr/local/bin/docker
WORKDIR /app
COPY --from=build /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=build /app/node_modules ./node_modules
# Paquets nécessaires à l'exécution (le web dépend de core et de vscode ; le moteur est un bundle).
COPY --from=build /app/packages/core/package.json /app/packages/core/
COPY --from=build /app/packages/core/dist /app/packages/core/dist
COPY --from=build /app/packages/core/node_modules /app/packages/core/node_modules
COPY --from=build /app/packages/messages/package.json /app/packages/messages/
COPY --from=build /app/packages/messages/dist /app/packages/messages/dist
COPY --from=build /app/packages/messages/node_modules /app/packages/messages/node_modules
COPY --from=build /app/packages/agent-sdk/package.json /app/packages/agent-sdk/
COPY --from=build /app/packages/agent-sdk/dist /app/packages/agent-sdk/dist
COPY --from=build /app/packages/agent-sdk/node_modules /app/packages/agent-sdk/node_modules
COPY --from=build /app/packages/agent-opencode/package.json /app/packages/agent-opencode/
COPY --from=build /app/packages/agent-opencode/dist /app/packages/agent-opencode/dist
COPY --from=build /app/packages/agent-opencode/node_modules /app/packages/agent-opencode/node_modules
COPY --from=build /app/packages/vscode/package.json /app/packages/vscode/
COPY --from=build /app/packages/vscode/dist /app/packages/vscode/dist
COPY --from=build /app/packages/vscode/media /app/packages/vscode/media
COPY --from=build /app/packages/vscode/node_modules /app/packages/vscode/node_modules
COPY --from=build /app/packages/vscode/run-engine.mjs /app/packages/vscode/run-engine.mjs
COPY --from=build /app/packages/vscode/bin /app/packages/vscode/bin
COPY --from=build /app/packages/web/package.json /app/packages/web/
COPY --from=build /app/packages/web/dist /app/packages/web/dist
COPY --from=build /app/packages/web/public /app/packages/web/public
COPY --from=build /app/packages/web/node_modules /app/packages/web/node_modules

# Dans le conteneur, l'écoute est ouverte pour le port publié ; la restriction à 127.0.0.1 se fait sur l'hôte
# (docker-compose.yml). REDWIDOW_DATA est défini par docker-compose.yml (même chemin absolu qu'à l'hôte).
ENV NODE_ENV=production \
    REDWIDOW_HOST=0.0.0.0 \
    REDWIDOW_PORT=8787
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.REDWIDOW_PORT||8787)+'/login',{redirect:'manual'}).then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"]
# Root volontairement (ADR 0057, décision 2) : pas de USER.
CMD ["node", "packages/web/dist/main.js"]

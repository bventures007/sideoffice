# The image of a self-hosted server (rule 44, docs/SELF-HOSTING.md). It stays in this folder: a file named Dockerfile in
# the root of the repository would be picked up by Railway, and the cloud would be built from it.
FROM node:22-slim AS build
WORKDIR /app
ENV CI=true NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@10.28.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && rm -rf .next/cache && pnpm prune --prod
# Which version this is (src/lib/build.ts). The commit comes from docker/start.sh, as .git is not copied.
ARG BUILD_COMMIT=
RUN printf '{"commit":"%s","at":"%s"}\n' "$BUILD_COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > build-info.json

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 SELF_HOST=1 FILES_DIR=/data/files
COPY --from=build /app/package.json /app/next.config.ts /app/build-info.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
# Applied when the server starts.
COPY --from=build /app/drizzle ./drizzle
COPY --from=build --chown=node:node /app/.next ./.next
RUN mkdir -p /data/files && chown -R node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 CMD ["node", "-e", "fetch('http://127.0.0.1:3000/login').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]

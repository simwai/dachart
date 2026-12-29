# DaChart self-host image. Two runtime targets:
#   app  the API server (also runs the paper service with another command)
#   web  nginx serving the built web app and proxying /api to the app
# docker-compose.yml wires them together; see docs/deployment.md.

# The build compiles the native modules (better-sqlite3) from source
# for this image's libc. A prebuilt binary linked against a different
# glibc loads fine at install time and fails only when the server
# starts, so nothing prebuilt is trusted here.
FROM node:22-bookworm AS build
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Husky's prepare hook needs a git checkout; the build context has none.
ENV HUSKY=0
COPY package.json package-lock.json .npmrc ./
COPY patches ./patches
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build:web && npm run build:server
# The runtime keeps the compiled native modules but none of the
# build toolchain's packages (vite, swc, compilers' JS wrappers).
RUN npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS app
ENV NODE_ENV=production
WORKDIR /app
# --chown throughout: a build context can carry restrictive file
# modes from the checkout it was tarred or cloned from, and the
# server must be able to read its own code as the node user.
COPY --chown=node:node --from=build /app/package.json ./package.json
COPY --chown=node:node --from=build /app/node_modules ./node_modules
COPY --chown=node:node --from=build /app/dist-server ./dist-server
# The database lives in /app/data; compose mounts the named volume
# over it, and the directory must exist (and be writable) before the
# mount and in plain `docker run` use alike.
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 8787
CMD ["node", "dist-server/server/main.js"]

FROM nginx:alpine AS web
COPY deploy/nginx-selfhost.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80

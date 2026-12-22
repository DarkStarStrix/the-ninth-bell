FROM node:24-bookworm-slim AS build
WORKDIR /game
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY LICENSE ATTRIBUTION.md index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY public ./public
COPY tests ./tests
COPY tools ./tools
RUN npm run build && chmod -R a+rX dist

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY --chown=101:101 nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /game/dist/ /srv/bell/
EXPOSE 8080

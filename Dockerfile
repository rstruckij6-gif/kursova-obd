FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/backend/package.json apps/backend/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY apps apps
COPY scripts scripts
COPY db db
RUN cd apps/backend && npx prisma generate && npx tsc -p tsconfig.json
RUN cd apps/web && npx vite build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 MEDIA_ROOT=/data/media MAIL_ROOT=/data/mail
COPY --from=build /app ./
RUN mkdir -p /data/media /data/mail && chown -R node:node /data
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=4s --start-period=20s CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["sh", "-c", "cd apps/backend && npx prisma migrate deploy && exec node dist/main.js"]

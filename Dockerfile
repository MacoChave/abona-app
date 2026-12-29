FROM node:24-alpine AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci

# Código completo con dependencias de desarrollo: pruebas y scripts.
FROM deps AS dev
COPY . .
CMD ["npm", "run", "check"]

# Navegador y aplicación compilada para las pruebas de Playwright. La versión de la imagen debe
# ser la misma que la de @playwright/test.
FROM mcr.microsoft.com/playwright:v1.63.0-noble AS e2e
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
CMD ["npm", "run", "test:e2e"]

FROM dev AS builder
# La configuración de Next.js se fija al compilar.
ARG SERVER_ACTIONS_ALLOWED_ORIGINS=""
RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]

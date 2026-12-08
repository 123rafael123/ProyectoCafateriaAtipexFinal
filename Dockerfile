# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.mjs ./
COPY public ./public
COPY src ./src

ARG VITE_SUPABASE_URL=""
ARG VITE_SUPABASE_ANON_KEY=""
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL
ENV VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY
ARG VITE_STORE_WHATSAPP=""
ENV VITE_STORE_WHATSAPP=$VITE_STORE_WHATSAPP
ARG VITE_STORE_ADDRESS=""
ENV VITE_STORE_ADDRESS=$VITE_STORE_ADDRESS
ARG VITE_STORE_HOURS=""
ENV VITE_STORE_HOURS=$VITE_STORE_HOURS
ARG VITE_STORE_DELIVERY=""
ENV VITE_STORE_DELIVERY=$VITE_STORE_DELIVERY

RUN npm run build

FROM nginx:1.27-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]


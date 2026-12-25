# Multi-stage Dockerfile dùng chung cho toàn bộ 7 dịch vụ NestJS (SOA-NCKH)
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund

COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY libs ./libs
COPY apps/api-gateway ./apps/api-gateway
COPY apps/auth-service ./apps/auth-service
COPY apps/sinh-vien-service ./apps/sinh-vien-service
COPY apps/de-tai-service ./apps/de-tai-service
COPY apps/dang-ky-service ./apps/dang-ky-service
COPY apps/notification-service ./apps/notification-service
COPY apps/report-service ./apps/report-service

# Build từng dịch vụ và gom vào /app/dist-all để tránh deleteOutDir xóa kết quả dịch vụ trước
RUN mkdir -p /app/dist-all && \
  for svc in auth-service sinh-vien-service de-tai-service dang-ky-service notification-service report-service api-gateway; do \
    npx nest build "$svc" && cp -r "dist/apps/$svc" "/app/dist-all/$svc"; \
  done

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

RUN apk add --no-cache tzdata
ENV TZ=Asia/Ho_Chi_Minh

COPY --from=builder /app/dist-all ./dist/apps
RUN mkdir -p /app/uploads

CMD ["node", "dist/apps/api-gateway/main.js"]

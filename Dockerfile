# HIKAYAT AMUK — online game server (zero npm dependencies)
FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
ENV NODE_ENV=production PORT=8080 ONLINE=1 DATA_DIR=/data NODE_OPTIONS=--max-old-space-size=160
RUN mkdir -p /data
EXPOSE 8080
CMD ["node", "server.js"]

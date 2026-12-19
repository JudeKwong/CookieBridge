FROM node:22-alpine
WORKDIR /app
COPY server.mjs .
ENV CB_RELAY_HOST=0.0.0.0
ENV CB_RELAY_PORT=8787
ENV CB_RELAY_DATA=/data
VOLUME ["/data"]
EXPOSE 8787
CMD ["node", "server.mjs"]

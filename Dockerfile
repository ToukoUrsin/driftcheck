FROM node:22-alpine
WORKDIR /app
COPY core ./core
COPY web ./web
COPY numbers.json ./web/public/numbers.json
RUN printf '{"type":"module"}' > package.json
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["node", "web/server.mjs"]

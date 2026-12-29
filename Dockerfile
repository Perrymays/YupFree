FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY server.js ./
COPY src ./src
COPY content ./content
COPY scripts/moderate.js scripts/export-email-list.js scripts/analytics-report.js scripts/gate-report.js ./scripts/
COPY public ./public
COPY data/zips.json data/areacodes.json data/demo-listings.json data/craigslist-areas.json data/metro-pop.json data/census-places-50k.json ./data/
ENV PORT=8080 DATA_DIR=/data
EXPOSE 8080
CMD ["node", "server.js"]

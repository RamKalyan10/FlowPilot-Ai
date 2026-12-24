FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY packages/contracts ./packages/contracts
COPY services/api ./services/api
COPY database ./database
RUN npm install --workspace=@flowpilot/contracts --workspace=@flowpilot/api --omit=dev
EXPOSE 4000
CMD ["node", "services/api/src/server.js"]

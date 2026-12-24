FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY packages/contracts ./packages/contracts
COPY services/worker ./services/worker
RUN npm install --workspace=@flowpilot/contracts --workspace=@flowpilot/worker --omit=dev
CMD ["node", "services/worker/src/index.js"]

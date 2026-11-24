FROM mcr.microsoft.com/playwright:v1.55.0-noble
WORKDIR /check
RUN npm install --no-audit --no-fund playwright@1.55.0
COPY run.mjs .
CMD ["node", "run.mjs"]

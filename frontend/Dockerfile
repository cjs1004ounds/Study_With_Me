# 개발 서버(dev)와 운영용 정적 파일 서버(prod)를 하나의 파일에서 만든다.
# docker build --target dev  : Vite 개발 서버
# docker build --target prod : 빌드 결과를 nginx로 서빙

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS dev
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

FROM deps AS build
COPY . .
# 비워 두면 같은 주소의 /api 로 요청한다. (nginx가 API 서버로 넘겨 줌)
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

FROM nginx:1.27-alpine AS prod
ENV API_UPSTREAM=api:8000
# 그림과 영상을 받아 오는 파일 저장소 주소. 화면이 불러올 수 있는 곳(Content-Security-Policy)에 들어간다.
ENV ASSET_ORIGINS=https://*.amazonaws.com
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
RUN mkdir -p /etc/nginx/conf.d/extra
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1/healthz || exit 1

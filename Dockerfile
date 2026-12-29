# The dependencies are plain JavaScript and WebAssembly, so they are installed on
# the platform that builds, and no step of either target platform needs emulation.
FROM --platform=$BUILDPLATFORM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS dependencies
WORKDIR /opt/octoform
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts \
  && mkdir /opt/commands \
  && ln -s /opt/octoform/bin/octoform.js /opt/commands/octoform

# dist/ comes built from the context. Node.js brings its own certificate
# authorities, and no system package is added.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
LABEL org.opencontainers.image.title="Octoform" \
  org.opencontainers.image.description="Declarative plan/apply governance for GitHub repositories, from one YAML file" \
  org.opencontainers.image.source="https://github.com/hector-ae21/octoform" \
  org.opencontainers.image.licenses="MIT" \
  org.opencontainers.image.documentation="https://hector-ae21.github.io/octoform-docs/"
COPY --from=dependencies /opt/octoform/node_modules /opt/octoform/node_modules
COPY --from=dependencies /opt/commands/ /usr/local/bin/
COPY package.json LICENSE /opt/octoform/
COPY --chmod=755 bin /opt/octoform/bin
COPY dist /opt/octoform/dist
WORKDIR /work
USER 1000:1000
ENTRYPOINT ["node", "/opt/octoform/bin/octoform.js"]

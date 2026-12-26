FROM node:24-bookworm-slim
ARG GECKODRIVER=v0.37.1
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl xz-utils bzip2 \
      libgtk-3-0 libdbus-glib-1-2 libasound2 libx11-xcb1 libxtst6 libxt6 libxcomposite1 libxdamage1 libxrandr2 libpci3 fonts-liberation \
    && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL "https://download.mozilla.org/?product=firefox-latest-ssl&os=linux64&lang=en-US" | tar -xJ -C /opt \
    && ln -s /opt/firefox/firefox /usr/local/bin/firefox \
    && curl -fsSL "https://github.com/mozilla/geckodriver/releases/download/${GECKODRIVER}/geckodriver-${GECKODRIVER}-linux64.tar.gz" | tar -xz -C /usr/local/bin

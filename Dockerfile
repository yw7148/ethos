FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe
WORKDIR /srv/ethos
COPY app/lab-keywords.mjs app/
COPY server/lab-inference.mjs server/public-lab.mjs server/
COPY scripts/serve-public-lab.mjs scripts/
USER 65532:65532
EXPOSE 4174
ENTRYPOINT ["/nodejs/bin/node", "scripts/serve-public-lab.mjs"]

// CommonJS helper used by local tooling; keep require() for Node execution.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { RedisMemoryServer } = require("redis-memory-server");

const redis = new RedisMemoryServer({
  instance: { port: 6379, ip: "127.0.0.1" },
});

redis
  .getHost()
  .then(async (host) => {
    const port = await redis.getPort();
    console.log(`redis ready ${host}:${port}`);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

import "./isolate.js";
for (const args of [["migrate", "deploy"], ["validate"], ["generate"]]) {
  const result = Bun.spawnSync(
    [
      "node",
      "node_modules/prisma/build/index.js",
      ...args,
      "--config",
      "prisma.test.config.ts",
    ],
    { stdout: "inherit", stderr: "inherit" },
  );
  if (result.exitCode) process.exit(1);
}

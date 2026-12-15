const major = Number(process.versions.node.split('.')[0]);

if (!Number.isFinite(major) || major < 22) {
  console.error(`[check-node] Node.js >= 22.12.0 required, found v${process.versions.node}`);
  process.exit(1);
}

console.log(`[check-node] Node.js v${process.versions.node} satisfies >=22.12.0.`);

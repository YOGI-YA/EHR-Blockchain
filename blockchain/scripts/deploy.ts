import fs from "node:fs";
import path from "node:path";
import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();

  console.log(
    `Deploying EHRRegistry with account ${deployer.address} on chainId ${network.chainId}...`,
  );

  const factory = await ethers.getContractFactory("EHRRegistry");
  const registry = await factory.deploy();
  await registry.waitForDeployment();

  const contractAddress = await registry.getAddress();
  console.log(`EHRRegistry deployed at: ${contractAddress}`);

  const deploymentInfo = {
    contractName: "EHRRegistry",
    address: contractAddress,
    chainId: network.chainId.toString(),
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
  };

  const outPath = path.resolve(__dirname, "..", "deployments.json");
  fs.writeFileSync(outPath, JSON.stringify(deploymentInfo, null, 2));
  console.log(`Saved deployment metadata to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

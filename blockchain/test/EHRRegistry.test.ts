import { expect } from "chai";
import { time } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { ethers } from "hardhat";

describe("EHRRegistry", function () {
  async function deployFixture() {
    const [owner, registrar, unauthorized] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("EHRRegistry");
    const registry = await Factory.deploy();
    await registry.waitForDeployment();
    return { registry, owner, registrar, unauthorized };
  }

  const recordId = ethers.keccak256(ethers.toUtf8Bytes("opaque-record-1"));
  const docHash = ethers.sha256(ethers.toUtf8Bytes("sample medical document"));
  const patientRef = ethers.keccak256(ethers.toUtf8Bytes("opaque-patient-1"));
  const hospitalRef = ethers.keccak256(ethers.toUtf8Bytes("opaque-hospital-1"));
  const doctorRef = ethers.keccak256(ethers.toUtf8Bytes("opaque-doctor-1"));

  it("sets deployer as owner and authorized registrar", async function () {
    const { registry, owner } = await deployFixture();
    expect(await registry.owner()).to.equal(owner.address);
    expect(await registry.authorizedRegistrars(owner.address)).to.equal(true);
  });

  it("allows owner to authorize/revoke registrars and blocks non-owners", async function () {
    const { registry, registrar, unauthorized } = await deployFixture();

    await expect(
      registry.connect(unauthorized).setRegistrar(registrar.address, true),
    ).to.be.revertedWithCustomError(registry, "Unauthorized");

    await expect(registry.setRegistrar(registrar.address, true))
      .to.emit(registry, "RegistrarStatusChanged")
      .withArgs(registrar.address, true);

    expect(await registry.authorizedRegistrars(registrar.address)).to.equal(
      true,
    );
  });

  it("registers a record hash, emits RecordRegistered, and verifies hash", async function () {
    const { registry, owner } = await deployFixture();

    await expect(
      registry.registerRecord(recordId, docHash, patientRef, hospitalRef),
    )
      .to.emit(registry, "RecordRegistered")
      .withArgs(
        recordId,
        docHash,
        patientRef,
        hospitalRef,
        owner.address,
        (v: bigint) => v > 0n,
      );

    const entry = await registry.getRecord(recordId);
    expect(entry.documentHash).to.equal(docHash);
    expect(entry.patientRef).to.equal(patientRef);
    expect(entry.hospitalRef).to.equal(hospitalRef);
    expect(entry.exists).to.equal(true);

    expect(await registry.verifyRecordHash(recordId, docHash)).to.equal(true);
    const wrongHash = ethers.sha256(ethers.toUtf8Bytes("tampered document"));
    expect(await registry.verifyRecordHash(recordId, wrongHash)).to.equal(
      false,
    );
  });

  it("rejects unauthorized registration, zero inputs, and duplicate record registration", async function () {
    const { registry, unauthorized } = await deployFixture();

    await expect(
      registry
        .connect(unauthorized)
        .registerRecord(recordId, docHash, patientRef, hospitalRef),
    ).to.be.revertedWithCustomError(registry, "Unauthorized");

    await expect(
      registry.registerRecord(
        ethers.ZeroHash,
        docHash,
        patientRef,
        hospitalRef,
      ),
    ).to.be.revertedWithCustomError(registry, "InvalidInput");

    await registry.registerRecord(recordId, docHash, patientRef, hospitalRef);

    await expect(
      registry.registerRecord(recordId, docHash, patientRef, hospitalRef),
    )
      .to.be.revertedWithCustomError(registry, "RecordAlreadyExists")
      .withArgs(recordId);
  });

  it("grants, verifies, expires, and revokes access permissions with events", async function () {
    const { registry, owner, unauthorized } = await deployFixture();
    const now = await time.latest();
    const expiresAt = now + 3600;

    // Specific record grant
    await expect(
      registry.grantAccess(patientRef, doctorRef, recordId, expiresAt),
    )
      .to.emit(registry, "AccessGranted")
      .withArgs(
        patientRef,
        doctorRef,
        recordId,
        expiresAt,
        owner.address,
        (v: bigint) => v > 0n,
      );

    expect(await registry.hasAccess(patientRef, doctorRef, recordId)).to.equal(
      true,
    );
    const otherRecord = ethers.keccak256(ethers.toUtf8Bytes("other-record"));
    expect(
      await registry.hasAccess(patientRef, doctorRef, otherRecord),
    ).to.equal(false);

    // Revoke access
    await expect(registry.revokeAccess(patientRef, doctorRef, recordId))
      .to.emit(registry, "AccessRevoked")
      .withArgs(
        patientRef,
        doctorRef,
        recordId,
        owner.address,
        (v: bigint) => v > 0n,
      );

    expect(await registry.hasAccess(patientRef, doctorRef, recordId)).to.equal(
      false,
    );

    // Revoking again reverts
    await expect(
      registry.revokeAccess(patientRef, doctorRef, recordId),
    ).to.be.revertedWithCustomError(registry, "PermissionNotActive");

    // Unauthorized grant reverts
    await expect(
      registry
        .connect(unauthorized)
        .grantAccess(patientRef, doctorRef, ethers.ZeroHash, expiresAt),
    ).to.be.revertedWithCustomError(registry, "Unauthorized");

    // Patient-wide grant expires automatically after expiresAt
    const shortExpiry = (await time.latest()) + 60;
    await registry.grantAccess(
      patientRef,
      doctorRef,
      ethers.ZeroHash,
      shortExpiry,
    );
    expect(
      await registry.hasAccess(patientRef, doctorRef, otherRecord),
    ).to.equal(true);

    await time.increase(120);
    expect(
      await registry.hasAccess(patientRef, doctorRef, otherRecord),
    ).to.equal(false);
  });
});

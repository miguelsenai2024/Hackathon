const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const paymentIdDe = (txid) => ethers.id(`pix:${txid}`); // igual ao back-end (api/src/chain.ts)

async function implantar() {
  const [admin, minter, maria, joao, golpista] = await ethers.getSigners();
  const Cota = await ethers.getContractFactory("CotaFundo");
  const cota = await Cota.deploy(admin.address, minter.address);
  return { cota, admin, minter, maria, joao, golpista };
}

/** Assina um pedido de resgate como a carteira faria (EIP-712). */
async function assinarResgate(cota, titular, cotas, prazo, mensagem, nonce) {
  const { chainId } = await ethers.provider.getNetwork();
  const dominio = { name: "CotaFundo", version: "1", chainId, verifyingContract: await cota.getAddress() };
  const tipos = {
    Resgate: [
      { name: "titular", type: "address" },
      { name: "cotas", type: "uint256" },
      { name: "nonce", type: "uint256" },
      { name: "prazo", type: "uint256" },
      { name: "mensagem", type: "string" },
    ],
  };
  const n = nonce ?? (await cota.nonces(titular.address));
  return titular.signTypedData(dominio, tipos, { titular: titular.address, cotas, nonce: n, prazo, mensagem });
}

const MSG = "Eu autorizo o resgate de 4 cotas do Fundo Glina Demo, no valor de R$ 40,00.";

describe("CotaFundo", () => {
  describe("dados básicos", () => {
    it("tem nome, símbolo e cotas inteiras", async () => {
      const { cota } = await loadFixture(implantar);
      expect(await cota.name()).to.equal("Cota Fundo Glina Demo");
      expect(await cota.symbol()).to.equal("CGLD");
      expect(await cota.decimals()).to.equal(0);
    });
  });

  describe("emitir", () => {
    it("o minter emite cotas e registra o pagamento", async () => {
      const { cota, minter, maria } = await loadFixture(implantar);
      const pid = paymentIdDe("txid-1");
      await expect(cota.connect(minter).emitir(pid, maria.address, 10))
        .to.emit(cota, "CotaEmitida")
        .withArgs(pid, maria.address, 10);
      expect(await cota.balanceOf(maria.address)).to.equal(10);
      expect(await cota.pagamentoProcessado(pid)).to.equal(true);
    });

    it("o mesmo pagamento NUNCA emite duas vezes", async () => {
      const { cota, minter, maria } = await loadFixture(implantar);
      const pid = paymentIdDe("txid-1");
      await cota.connect(minter).emitir(pid, maria.address, 10);
      await expect(cota.connect(minter).emitir(pid, maria.address, 10))
        .to.be.revertedWithCustomError(cota, "PagamentoJaProcessado")
        .withArgs(pid);
      expect(await cota.balanceOf(maria.address)).to.equal(10);
    });

    it("quem não é minter não emite (nem o próprio usuário, nem o admin)", async () => {
      const { cota, admin, golpista } = await loadFixture(implantar);
      for (const quem of [golpista, admin]) {
        await expect(cota.connect(quem).emitir(paymentIdDe("x"), quem.address, 1)).to.be.revertedWithCustomError(
          cota,
          "AccessControlUnauthorizedAccount",
        );
      }
    });

    it("não emite zero cotas", async () => {
      const { cota, minter, maria } = await loadFixture(implantar);
      await expect(cota.connect(minter).emitir(paymentIdDe("z"), maria.address, 0)).to.be.revertedWithCustomError(
        cota,
        "QuantidadeZero",
      );
    });
  });

  describe("resgatar", () => {
    async function comCotas() {
      const f = await implantar();
      await f.cota.connect(f.minter).emitir(paymentIdDe("txid-1"), f.maria.address, 10);
      const prazo = (await time.latest()) + 600;
      return { ...f, prazo };
    }

    it("queima as cotas com a assinatura da titular, mesmo enviado por outra conta (back-end paga o gás)", async () => {
      const { cota, minter, maria, prazo } = await loadFixture(comCotas);
      const sig = await assinarResgate(cota, maria, 4, prazo, MSG);
      await expect(cota.connect(minter).resgatar(maria.address, 4, prazo, MSG, sig))
        .to.emit(cota, "CotaResgatada")
        .withArgs(maria.address, 4, 0, MSG);
      expect(await cota.balanceOf(maria.address)).to.equal(6);
      expect(await cota.totalSupply()).to.equal(6);
    });

    it("ninguém resgata cotas de outra pessoa", async () => {
      const { cota, maria, golpista, prazo } = await loadFixture(comCotas);
      const sigDoGolpista = await assinarResgate(cota, golpista, 4, prazo, MSG, 0n);
      await expect(
        cota.connect(golpista).resgatar(maria.address, 4, prazo, MSG, sigDoGolpista),
      ).to.be.revertedWithCustomError(cota, "AssinaturaInvalida");
      expect(await cota.balanceOf(maria.address)).to.equal(10);
    });

    it("a mesma assinatura não pode ser usada duas vezes (nonce)", async () => {
      const { cota, maria, prazo } = await loadFixture(comCotas);
      const sig = await assinarResgate(cota, maria, 4, prazo, MSG);
      await cota.resgatar(maria.address, 4, prazo, MSG, sig);
      await expect(cota.resgatar(maria.address, 4, prazo, MSG, sig)).to.be.revertedWithCustomError(
        cota,
        "AssinaturaInvalida",
      );
      expect(await cota.balanceOf(maria.address)).to.equal(6);
    });

    it("trocar a quantidade ou o texto depois de assinar invalida a assinatura", async () => {
      const { cota, maria, prazo } = await loadFixture(comCotas);
      const sig = await assinarResgate(cota, maria, 4, prazo, MSG);
      await expect(cota.resgatar(maria.address, 9, prazo, MSG, sig)).to.be.revertedWithCustomError(
        cota,
        "AssinaturaInvalida",
      );
      await expect(
        cota.resgatar(maria.address, 4, prazo, MSG.replace("4 cotas", "9 cotas"), sig),
      ).to.be.revertedWithCustomError(cota, "AssinaturaInvalida");
    });

    it("assinatura vencida é recusada", async () => {
      const { cota, maria, prazo } = await loadFixture(comCotas);
      const sig = await assinarResgate(cota, maria, 4, prazo, MSG);
      await time.increaseTo(prazo + 1);
      await expect(cota.resgatar(maria.address, 4, prazo, MSG, sig))
        .to.be.revertedWithCustomError(cota, "ResgateExpirado")
        .withArgs(prazo);
    });

    it("não resgata mais do que tem", async () => {
      const { cota, maria, prazo } = await loadFixture(comCotas);
      const sig = await assinarResgate(cota, maria, 11, prazo, MSG);
      await expect(cota.resgatar(maria.address, 11, prazo, MSG, sig)).to.be.revertedWithCustomError(
        cota,
        "ERC20InsufficientBalance",
      );
    });

    it("assinatura malformada é recusada sem travar o contrato", async () => {
      const { cota, maria, prazo } = await loadFixture(comCotas);
      await expect(cota.resgatar(maria.address, 4, prazo, MSG, "0x1234")).to.be.revertedWithCustomError(
        cota,
        "AssinaturaInvalida",
      );
    });
  });
});

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Nonces} from "@openzeppelin/contracts/utils/Nonces.sol";

/// @title Cota tokenizada de um fundo de demonstração (Hacklab Glina 2026, desafio 08)
/// @notice 1 token = 1 cota inteira. Só o back-end (MINTER_ROLE) emite, e cada Pix emite UMA vez.
///         O resgate exige a assinatura do titular sobre uma mensagem em português (EIP-712),
///         e qualquer um pode enviá-la (o back-end paga o gás para o usuário).
contract CotaFundo is ERC20, AccessControl, EIP712, Nonces {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    /// @dev O que a pessoa assina no resgate. `mensagem` é o texto em português mostrado antes de assinar.
    bytes32 public constant RESGATE_TYPEHASH =
        keccak256("Resgate(address titular,uint256 cotas,uint256 nonce,uint256 prazo,string mensagem)");

    /// @notice Idempotência on-chain: paymentId = keccak256("pix:" + txid)
    mapping(bytes32 paymentId => bool) public pagamentoProcessado;

    event CotaEmitida(bytes32 indexed paymentId, address indexed para, uint256 quantidade);
    event CotaResgatada(address indexed titular, uint256 quantidade, uint256 nonce, string mensagem);

    error PagamentoJaProcessado(bytes32 paymentId);
    error QuantidadeZero();
    error ResgateExpirado(uint256 prazo);
    error AssinaturaInvalida();

    constructor(address admin, address minter) ERC20("Cota Fundo Glina Demo", "CGLD") EIP712("CotaFundo", "1") {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(MINTER_ROLE, minter);
    }

    /// @notice Cotas são inteiras.
    function decimals() public pure override returns (uint8) {
        return 0;
    }

    /// @notice Emite `quantidade` cotas para `para` referentes a um pagamento Pix.
    /// @dev Reverte se o mesmo paymentId já foi processado: um Pix nunca vira duas emissões.
    function emitir(bytes32 paymentId, address para, uint256 quantidade) external onlyRole(MINTER_ROLE) {
        if (quantidade == 0) revert QuantidadeZero();
        if (pagamentoProcessado[paymentId]) revert PagamentoJaProcessado(paymentId);
        pagamentoProcessado[paymentId] = true;
        _mint(para, quantidade);
        emit CotaEmitida(paymentId, para, quantidade);
    }

    /// @notice Resgata (queima) cotas do titular mediante a assinatura dele.
    /// @dev O nonce impede reusar a mesma assinatura; o prazo impede usar uma assinatura velha.
    function resgatar(
        address titular,
        uint256 cotas,
        uint256 prazo,
        string calldata mensagem,
        bytes calldata assinatura
    ) external {
        if (cotas == 0) revert QuantidadeZero();
        if (block.timestamp > prazo) revert ResgateExpirado(prazo);
        uint256 nonce = _useNonce(titular);
        bytes32 digest = _hashTypedDataV4(
            keccak256(abi.encode(RESGATE_TYPEHASH, titular, cotas, nonce, prazo, keccak256(bytes(mensagem))))
        );
        (address assinante, ECDSA.RecoverError erro, ) = ECDSA.tryRecover(digest, assinatura);
        if (erro != ECDSA.RecoverError.NoError || assinante != titular) revert AssinaturaInvalida();
        _burn(titular, cotas);
        emit CotaResgatada(titular, cotas, nonce, mensagem);
    }

    /// @notice Domínio EIP-712 (para o back-end montar a assinatura).
    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }
}

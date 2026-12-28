// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/*
 * OleaConstancia: una constancia digital que no se vende ni se transfiere.
 *
 * ESTADO: BORRADOR. No está desplegado en ninguna red y nadie independiente lo ha auditado.
 * Si alguien te vende «Kril de OLEA», es una estafa.
 *
 * Qué es: un ERC-1155 mínimo. Cada número (id) es una sola constancia, para una sola dirección.
 * Qué no tiene, a propósito:
 *   - precio, venta, subasta ni función que reciba dinero;
 *   - transferencias ni permisos para que un tercero la mueva;
 *   - intereses, reparto de ganancias, votos ni promesa de valor futuro.
 *
 * Privacidad: aquí no van nombres, correos ni montos. Solo la huella del recibo. Lo que se escribe
 * en una cadena pública no se borra: anular quita la constancia, no la historia.
 *
 * Confianza: el emisor decide quién recibe y puede anular errores. Eso es un poder real; antes de
 * usarlo en serio debería ser una cuenta de varias firmas de una entidad legal, no de una persona.
 */

interface IERC1155Receiver {
    function onERC1155Received(address operator, address from, uint256 id, uint256 value, bytes calldata data)
        external
        returns (bytes4);
}

contract OleaConstancia {
    // Eventos del estándar ERC-1155. ApprovalForAll y URI no se emiten nunca: no hay permisos ni cambio de dirección.
    event TransferSingle(address indexed operator, address indexed from, address indexed to, uint256 id, uint256 value);
    event TransferBatch(address indexed operator, address indexed from, address indexed to, uint256[] ids, uint256[] values);
    event ApprovalForAll(address indexed account, address indexed operator, bool approved);
    event URI(string value, uint256 indexed id);

    event EmisorPropuesto(address indexed actual, address indexed propuesto);
    event EmisorCambiado(address indexed anterior, address indexed nuevo);

    error Intransferible();
    error SoloEmisor();
    error SoloPropuesto();
    error DireccionVacia();
    error ReciboVacio();
    error NumeroUsado(uint256 id);
    error NoExiste(uint256 id);
    error NoEsTuya(uint256 id);
    error LargosDistintos();
    error ReceptorNoAcepta();

    address public emisor;
    address public emisorPropuesto;

    /// Quién tiene cada constancia. Cero: nunca se dio, se anuló o la persona renunció.
    mapping(uint256 id => address) public titularDe;
    /// SHA-256 del recibo o acta. Se conserva tras anular, para que el número no se reutilice.
    mapping(uint256 id => bytes32) public reciboDe;

    /// Dirección de los metadatos, con {id} dentro, como pide el estándar. No se puede cambiar.
    string private _uri;

    modifier soloEmisor() {
        if (msg.sender != emisor) revert SoloEmisor();
        _;
    }

    constructor(string memory uri_) {
        emisor = msg.sender;
        _uri = uri_;
        emit EmisorCambiado(address(0), msg.sender);
    }

    // ---------------------------------------------------------------- dar, anular y renunciar

    /// Da la constancia `id` a `persona`. `recibo` es la huella SHA-256 del recibo o acta.
    function otorgar(address persona, uint256 id, bytes32 recibo) external soloEmisor {
        if (persona == address(0)) revert DireccionVacia();
        if (recibo == bytes32(0)) revert ReciboVacio();
        if (reciboDe[id] != bytes32(0)) revert NumeroUsado(id);
        titularDe[id] = persona;
        reciboDe[id] = recibo;
        emit TransferSingle(msg.sender, address(0), persona, id, 1);
        // El estándar obliga a preguntar a un contrato si acepta. Va al final: el estado ya quedó escrito.
        if (persona.code.length > 0) {
            bytes4 r = IERC1155Receiver(persona).onERC1155Received(msg.sender, address(0), id, 1, "");
            if (r != IERC1155Receiver.onERC1155Received.selector) revert ReceptorNoAcepta();
        }
    }

    /// El emisor corrige un error. El número no se vuelve a usar.
    function anular(uint256 id) external soloEmisor {
        _quitar(id);
    }

    /// La persona la devuelve cuando quiera, sin pedir permiso.
    function renunciar(uint256 id) external {
        if (titularDe[id] != msg.sender) revert NoEsTuya(id);
        _quitar(id);
    }

    function _quitar(uint256 id) private {
        address persona = titularDe[id];
        if (persona == address(0)) revert NoExiste(id);
        delete titularDe[id];
        emit TransferSingle(msg.sender, persona, address(0), id, 1);
    }

    // ---------------------------------------------------------------- cambio de emisor, en dos pasos

    function proponerEmisor(address nuevo) external soloEmisor {
        emisorPropuesto = nuevo;
        emit EmisorPropuesto(emisor, nuevo);
    }

    /// Lo acepta la dirección nueva: así no se pierde el control por un error de tecleo.
    function aceptarEmisor() external {
        if (msg.sender != emisorPropuesto) revert SoloPropuesto();
        emit EmisorCambiado(emisor, msg.sender);
        emisor = msg.sender;
        delete emisorPropuesto;
    }

    // ---------------------------------------------------------------- lectura ERC-1155

    function balanceOf(address account, uint256 id) public view returns (uint256) {
        return account != address(0) && titularDe[id] == account ? 1 : 0;
    }

    function balanceOfBatch(address[] calldata accounts, uint256[] calldata ids)
        external
        view
        returns (uint256[] memory saldos)
    {
        if (accounts.length != ids.length) revert LargosDistintos();
        saldos = new uint256[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            saldos[i] = balanceOf(accounts[i], ids[i]);
        }
    }

    function uri(uint256) external view returns (string memory) {
        return _uri;
    }

    function isApprovedForAll(address, address) external pure returns (bool) {
        return false;
    }

    // ---------------------------------------------------------------- lo que esta ficha no hace

    function safeTransferFrom(address, address, uint256, uint256, bytes calldata) external pure {
        revert Intransferible();
    }

    function safeBatchTransferFrom(address, address, uint256[] calldata, uint256[] calldata, bytes calldata)
        external
        pure
    {
        revert Intransferible();
    }

    function setApprovalForAll(address, bool) external pure {
        revert Intransferible();
    }

    // ---------------------------------------------------------------- ERC-165

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return interfaceId == 0x01ffc9a7 // ERC-165
            || interfaceId == 0xd9b67a26 // ERC-1155
            || interfaceId == 0x0e89341c; // ERC-1155 Metadata URI
    }
}

import { buildSalesKit } from "../salesKit";
import CopyButton from "./CopyButton";

export default function SalesKitModal({ product, onClose }) {
  const kit = buildSalesKit(product);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>🛒 Kit de Venta Shopify</h2>
          <button className="modal-close" type="button" onClick={onClose}>
            ✕
          </button>
        </div>
        <p className="modal-subtitle">{kit.productName}</p>

        <section className="kit-block">
          <div className="kit-block-header">
            <h3>Buyer Persona</h3>
            <CopyButton text={kit.buyerPersona} />
          </div>
          <p>{kit.buyerPersona}</p>
        </section>

        <section className="kit-block">
          <div className="kit-block-header">
            <h3>Copy AIDA</h3>
            <CopyButton text={kit.aidaFull} />
          </div>
          <p>
            <strong>Atención:</strong> {kit.aida.atencion}
          </p>
          <p>
            <strong>Interés:</strong> {kit.aida.interes}
          </p>
          <p>
            <strong>Deseo:</strong> {kit.aida.deseo}
          </p>
          <p>
            <strong>Acción:</strong> {kit.aida.accion}
          </p>
        </section>

        <section className="kit-block">
          <div className="kit-block-header">
            <h3>Gatillo de Urgencia</h3>
            <CopyButton text={kit.urgencia} />
          </div>
          <p>{kit.urgencia}</p>
        </section>

        <section className="kit-block">
          <div className="kit-block-header">
            <h3>Tabla Comparativa</h3>
            <CopyButton text={kit.comparativaText} />
          </div>
          <table className="comparison-table">
            <thead>
              <tr>
                <th>✅ {kit.comparativa.nuestroLabel}</th>
                <th>❌ {kit.comparativa.tradicionalLabel}</th>
              </tr>
            </thead>
            <tbody>
              {kit.comparativa.nuestroItems.map((item, i) => (
                <tr key={item}>
                  <td className="check-cell">✅ {item}</td>
                  <td className="cross-cell">
                    ❌ {kit.comparativa.tradicionalItems[i]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

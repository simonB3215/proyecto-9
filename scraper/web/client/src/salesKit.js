export function buildSalesKit(product) {
  const name = (product.dropi_product_name && String(product.dropi_product_name).trim()) || "este producto";
  const stock = (product.dropi_stock && String(product.dropi_stock).trim()) || "pocas";

  const aida = {
    atencion: `¿Cansado de los problemas con tu ${name}? Descubre la solución definitiva.`,
    interes: `Nuestro ${name} está diseñado para facilitarte la vida diaria con materiales de alta calidad.`,
    deseo: `Maximiza tu tiempo y espacio. Fácil de usar, duradero y no requiere instalaciones complejas.`,
    accion: `Pide hoy y PAGA AL RECIBIR en la puerta de tu casa. ¡Envío Gratis a todo Chile!`,
  };

  return {
    productName: name,
    buyerPersona:
      "Mujeres de 25 a 50 años en Chile. Quieren soluciones prácticas, rápidas y que inspiren confianza con pago contra entrega.",
    aida,
    aidaFull:
      `ATENCIÓN: ${aida.atencion}\n\n` +
      `INTERÉS: ${aida.interes}\n\n` +
      `DESEO: ${aida.deseo}\n\n` +
      `ACCIÓN: ${aida.accion}`,
    urgencia: `🔥 Alta demanda en TikTok. Solo nos quedan ${stock} unidades disponibles en nuestra bodega.`,
    comparativa: {
      nuestroLabel: `Nuestro ${name}`,
      nuestroItems: [
        "Pago contra entrega, sin riesgo",
        "Envío gratis a todo Chile",
        "Stock real y disponible ahora",
        "Calidad verificada",
      ],
      tradicionalLabel: "Opciones Tradicionales",
      tradicionalItems: [
        "Pago por adelantado obligatorio",
        "Costos de envío ocultos",
        "Disponibilidad incierta",
        "Sin garantía de calidad",
      ],
    },
    comparativaText:
      "✅ Nuestro producto: Pago contra entrega, sin riesgo | Envío gratis a todo Chile | Stock real y disponible ahora | Calidad verificada\n\n" +
      "❌ Opciones Tradicionales: Pago por adelantado obligatorio | Costos de envío ocultos | Disponibilidad incierta | Sin garantía de calidad",
  };
}

import { useMemo, useState } from "react";

function detectUrlColumns(rows, columns) {
  return columns.filter((col) => {
    const values = rows.map((r) => r[col]).filter(Boolean);
    if (values.length === 0) return false;
    const urlish = values.filter((v) => /^https?:\/\//.test(v));
    return urlish.length / values.length > 0.5;
  });
}

function isMatchReady(row) {
  const score = Number(row.dropi_match_score);
  const stock = Number(row.dropi_stock);
  return !Number.isNaN(score) && !Number.isNaN(stock) && score >= 70 && stock >= 50;
}

export default function ProductsTable({ rows, onPrepareShopify }) {
  const columns = rows.length ? Object.keys(rows[0]) : [];
  const urlColumns = useMemo(() => detectUrlColumns(rows, columns), [rows, columns]);
  const hasDropiData = columns.includes("dropi_match_score");
  const hasAnyMatch = hasDropiData && rows.some(r => r.dropi_found === "True");

  const [sortColumn, setSortColumn] = useState("days_active");
  const [sortDir, setSortDir] = useState("desc");

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const va = a[sortColumn];
      const vb = b[sortColumn];
      const na = Number(va);
      const nb = Number(vb);
      let cmp;
      if (va !== "" && vb !== "" && !Number.isNaN(na) && !Number.isNaN(nb)) {
        cmp = na - nb;
      } else {
        cmp = String(va ?? "").localeCompare(String(vb ?? ""));
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortColumn, sortDir]);

  function handleHeaderClick(col) {
    if (col === sortColumn) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(col);
      setSortDir("desc");
    }
  }

  if (!rows.length) {
    return (
      <p className="empty-state">
        Ningún producto coincide con los filtros seleccionados.
      </p>
    );
  }

  return (
    <div className="table-wrapper">
      <table className="products-table">
        <thead>
          <tr>
            {hasAnyMatch && <th>Match</th>}
            {columns.map((col) => (
              <th key={col} onClick={() => handleHeaderClick(col)}>
                {col}
                {sortColumn === col ? (sortDir === "asc" ? " ▲" : " ▼") : ""}
              </th>
            ))}
            {hasAnyMatch && <th>Acciones</th>}
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((row, i) => (
            <tr key={row.library_id ?? i}>
              {hasAnyMatch && (
                <td>
                  {isMatchReady(row) && (
                    <span className="match-badge">✅ MATCH LISTO</span>
                  )}
                </td>
              )}
              {columns.map((col) => (
                <td key={col}>
                  {urlColumns.includes(col) && row[col] ? (
                    <a href={row[col]} target="_blank" rel="noreferrer">
                      Ver Link 🔗
                    </a>
                  ) : (
                    row[col]
                  )}
                </td>
              ))}
              {hasAnyMatch && (
                <td>
                  {row.dropi_found === "True" && (
                    <button
                      className="prepare-shopify-button"
                      type="button"
                      onClick={() => onPrepareShopify(row)}
                    >
                      🛒 Preparar Shopify
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

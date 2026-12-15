import type { Graph } from './editorStore';
import type { Packet } from './liveModel';
import { packetStates } from './liveModel';

export function PacketInspector({
  graph,
  packetCount,
  weatherPacket,
  number,
  selectPacket,
  packet,
  packetError,
  hop,
  setStep,
  active,
  nodeName
}: {
  graph: Graph;
  packetCount: number;
  weatherPacket?: number | null;
  number: number;
  selectPacket: (value: number) => void;
  packet: Packet | null;
  packetError: string;
  hop?: number;
  setStep: (step: { packet: number; index: number } | null) => void;
  active: boolean;
  nodeName: (id: string) => string;
}) {
  return (
    <fieldset className="packet-inspector">
      <legend>Inspector de paquetes</legend>
      {packetCount === 0 ? (
        <p>Esperando la primera solicitud del generador…</p>
      ) : (
        <>
          <div className="actions">
            {weatherPacket && (
              <button onClick={() => selectPacket(weatherPacket)}>Open-Meteo · #{weatherPacket}</button>
            )}
            <label>
              Paquete (1–{packetCount})
              <input
                type="number"
                min={1}
                max={packetCount}
                key={number}
                defaultValue={number}
                onBlur={e => {
                  const value = e.target.valueAsNumber;
                  if (Number.isInteger(value) && value >= 1 && value <= packetCount) selectPacket(value);
                  else e.target.value = String(number);
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />
            </label>
            <button disabled={number <= 1} onClick={() => selectPacket(number - 1)}>
              Anterior
            </button>
            <button disabled={number >= packetCount} onClick={() => selectPacket(number + 1)}>
              Siguiente
            </button>
            <button disabled={number === packetCount} onClick={() => selectPacket(packetCount)}>
              Último paquete
            </button>
          </div>
          {packetError && <p role="alert">{packetError}</p>}
          {packet ? (
            <div className="packet-detail">
              <div>
                <strong>
                  Paquete #{packet.id}
                  {packet.payload.weather && ' · Open-Meteo'}
                </strong>
                <p>
                  {packet.state === 'inFlight' && !active
                    ? 'Sin finalizar'
                    : (packetStates[packet.state] ?? packet.state)}
                </p>
                <p>
                  Origen · {nodeName(packet.source)}
                  <br />
                  Último nodo visitado · {nodeName(packet.node)}
                </p>
                <small>
                  Creado a {packet.started.toFixed(4)} s · última actividad a {packet.updated.toFixed(4)} s
                </small>
                <div className="packet-hops">
                  {packet.hops.map((node, index) => (
                    <button
                      key={index}
                      aria-pressed={index === (hop ?? packet.hops.length - 1)}
                      onClick={() => setStep({ packet: packet.id, index })}
                    >
                      {index + 1} · {nodeName(node)}
                    </button>
                  ))}
                  {hop !== undefined && <button onClick={() => setStep(null)}>Seguir en directo</button>}
                </div>
              </div>
              <div>
                <strong>
                  Clave {packet.payload.key} · prioridad {packet.payload.priority}
                </strong>
                {packet.transfers?.map((t, i) => {
                  const e = graph.edges.find(x => x.source === t.source && x.target === t.target);
                  return (
                    <p key={i}>
                      {nodeName(t.source)} → {nodeName(t.target)} · {e?.latencyMs ?? 0} ms ·{' '}
                      {e?.failurePct ?? 0} % de fallo ·{' '}
                      {t.result === 'delivered' ? 'Entregado' : packetStates[t.result]}
                    </p>
                  );
                })}
                {packet.payload.weather?.map((result, index) => (
                  <div key={index}>
                    <p>
                      {nodeName(result.nodeId)} · {result.city}
                    </p>
                    {result.error ? (
                      <p>
                        {result.error === 'limited'
                          ? 'Límite de llamadas reales. Sin consulta al proveedor.'
                          : result.error === 'timeout'
                            ? 'Tiempo agotado'
                            : 'Proveedor no disponible'}{' '}
                        {result.httpStatus && 'HTTP ' + result.httpStatus}
                      </p>
                    ) : (
                      result.exchange && (
                        <>
                          <strong>
                            {result.cacheId
                              ? 'Respuesta reutilizada por ' + nodeName(result.cacheId)
                              : 'Consulta real a Open-Meteo'}
                          </strong>
                          <pre>
                            {result.exchange.method} {result.exchange.url}
                          </pre>
                          <p>
                            HTTP {result.httpStatus} · {result.responseTimeMs} ms en la consulta original
                          </p>
                          <small>{new Date(result.observedAt).toLocaleString()}</small>
                          <details>
                            <summary>Respuesta JSON del proveedor</summary>
                            <pre>{JSON.stringify(result.exchange.response, null, 2)}</pre>
                          </details>
                        </>
                      )
                    )}
                  </div>
                ))}
                {!packet.payload.weather && <pre>{JSON.stringify(packet.payload, null, 2)}</pre>}
              </div>
            </div>
          ) : (
            !packetError && <p>Cargando paquete…</p>
          )}
        </>
      )}
    </fieldset>
  );
}

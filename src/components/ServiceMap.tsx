import type { ServiceMapEdge, ServiceMapNode } from "@/lib/dashboard-model";

function nodeCenter(node: ServiceMapNode) {
  return { x: node.x + node.width, y: node.y + 22 };
}

function nodeEntry(node: ServiceMapNode) {
  return { x: node.x, y: node.y + 22 };
}

export function ServiceMap({
  nodes,
  edges,
  ariaLabel = "Service dependency map",
}: {
  nodes: ServiceMapNode[];
  edges: ServiceMapEdge[];
  ariaLabel?: string;
}) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return (
    <div className="service-map-wrap">
      <svg className="service-map-svg" viewBox="0 0 460 200" role="img" aria-label={ariaLabel}>
        {edges.map((edge, index) => {
          const source = byId.get(edge.from);
          const target = byId.get(edge.to);
          if (!source || !target) return null;
          const from = nodeCenter(source);
          const to = nodeEntry(target);
          const mid = (from.x + to.x) / 2;
          const d = `M ${from.x} ${from.y} C ${mid} ${from.y} ${mid} ${to.y} ${to.x} ${to.y}`;
          return (
            <path
              key={`${edge.from}-${edge.to}-${index}`}
              className={`map-edge${edge.alert ? " alert" : ""}`}
              d={d}
            />
          );
        })}
        {nodes.map((node) => (
          <g className={`map-node ${node.status}`} key={node.id}>
            <rect x={node.x} y={node.y} width={node.width} height="44" rx="9" />
            <circle cx={node.x + 13} cy={node.y + 14} r="3.5" />
            <text x={node.x + 22} y={node.y + 18}>
              {node.label}
            </text>
            <text className="map-meta" x={node.x + 13} y={node.y + 33}>
              {node.meta}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

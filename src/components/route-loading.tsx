type RouteLoadingProps = {
  eyebrow?: string;
  title: string;
  description: string;
};

export function RouteLoading(props: RouteLoadingProps) {
  return (
    <div
      style={{
        position: "fixed",
        top: 18,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 60,
        width: "min(420px, calc(100vw - 28px))",
        pointerEvents: "none"
      }}
    >
      <section
        style={{
          borderRadius: 18,
          border: "1px solid var(--border)",
          background: "rgba(255, 255, 255, 0.9)",
          boxShadow: "0 10px 30px rgba(31, 43, 56, 0.12)",
          backdropFilter: "blur(14px)",
          padding: "12px 14px",
          display: "grid",
          gap: 10
        }}
      >
        <div
          style={{
            display: "grid",
            gap: 4
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10
            }}
          >
            <p
              style={{
                margin: 0,
                color: "var(--accent)",
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: "0.14em",
                textTransform: "uppercase"
              }}
            >
              {props.eyebrow ?? "Loading"}
            </p>
            <span
              aria-hidden="true"
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                background: "var(--accent)",
                opacity: 0.82
              }}
            />
          </div>
          <strong
            style={{
              margin: 0,
              fontSize: 15,
              lineHeight: 1.35,
              fontWeight: 700
            }}
          >
            {props.title}
          </strong>
          <p
            style={{
              margin: 0,
              color: "var(--muted)",
              fontSize: 12,
              lineHeight: 1.5
            }}
          >
            {props.description}
          </p>
        </div>

        <div
          aria-hidden="true"
          style={{
            width: "100%",
            height: 6,
            overflow: "hidden",
            borderRadius: 999,
            background: "rgba(47, 91, 134, 0.12)"
          }}
        >
          <div
            style={{
              width: "32%",
              height: "100%",
              borderRadius: 999,
              background: "linear-gradient(90deg, #7da4c7 0%, #2f5b86 100%)",
              animation: "route-loading-slide 1.1s ease-in-out infinite alternate"
            }}
          />
        </div>
      </section>
    </div>
  );
}

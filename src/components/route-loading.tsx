type RouteLoadingProps = {
  eyebrow?: string;
  title: string;
  description: string;
};

export function RouteLoading(props: RouteLoadingProps) {
  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "40px 20px 72px",
        display: "grid",
        placeItems: "center"
      }}
    >
      <section
        style={{
          width: "min(560px, 100%)",
          borderRadius: 28,
          border: "1px solid var(--border)",
          background: "rgba(255, 255, 255, 0.94)",
          boxShadow: "var(--shadow-sm)",
          padding: 28,
          display: "grid",
          gap: 18
        }}
      >
        <div style={{ display: "grid", gap: 8 }}>
          <p
            style={{
              margin: 0,
              color: "var(--accent)",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.16em",
              textTransform: "uppercase"
            }}
          >
            {props.eyebrow ?? "Loading"}
          </p>
          <h1
            style={{
              margin: 0,
              fontFamily: "var(--font-serif)",
              fontSize: "clamp(1.8rem, 3vw, 2.6rem)",
              lineHeight: 1.04
            }}
          >
            {props.title}
          </h1>
          <p
            style={{
              margin: 0,
              color: "var(--muted)",
              lineHeight: 1.7
            }}
          >
            {props.description}
          </p>
        </div>

        <div
          aria-hidden="true"
          style={{
            width: "100%",
            height: 10,
            overflow: "hidden",
            borderRadius: 999,
            background: "rgba(47, 91, 134, 0.12)"
          }}
        >
          <div
            style={{
              width: "38%",
              height: "100%",
              borderRadius: 999,
              background: "linear-gradient(90deg, #7da4c7 0%, #2f5b86 100%)",
              animation: "route-loading-slide 1.1s ease-in-out infinite alternate"
            }}
          />
        </div>
      </section>
    </main>
  );
}

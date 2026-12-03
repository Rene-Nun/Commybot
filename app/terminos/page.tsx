export default function TerminosPage() {
  return (
    <main className="min-h-screen bg-white text-black antialiased">
      <div className="mx-auto max-w-2xl px-6 py-10">
        <h1 className="mb-2 font-serif text-3xl">Términos de Servicio</h1>
        <p className="mb-8 text-xs text-neutral-400">Última actualización: diciembre de 2026</p>

        <div className="space-y-6 text-sm leading-relaxed text-neutral-700">
          <section>
            <h2 className="mb-1 font-semibold text-black">1. Aceptación</h2>
            <p>Al usar Commy aceptas estos términos. Si no estás de acuerdo, no uses el servicio.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">2. Servicio</h2>
            <p>Commy genera banners y textos para redes sociales a partir de la información de tu negocio.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">3. Prueba gratuita</h2>
            <p>Cada cuenta incluye 3 diseños gratuitos. Después, necesitas una suscripción activa para seguir generando.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">4. Suscripción y pagos</h2>
            <p>La suscripción se cobra de forma mensual a través de Stripe. Puedes cancelar cuando quieras; conservarás el acceso hasta el final del periodo pagado. No hay reembolsos por periodos ya usados.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">5. Uso permitido</h2>
            <p>No puedes usar el servicio para contenido ilegal, ofensivo, engañoso o que infrinja derechos de terceros.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">6. Propiedad</h2>
            <p>Tú conservas la propiedad de tu logo, tu marca y los diseños que generes. Nosotros conservamos la propiedad de la plataforma y su tecnología.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">7. Responsabilidad</h2>
            <p>El servicio se ofrece "tal cual". No garantizamos resultados específicos. Nuestra responsabilidad total se limita al monto que pagaste en el último mes.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">8. Terminación</h2>
            <p>Podemos suspender o cancelar cuentas que violen estos términos.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">9. Ley aplicable</h2>
            <p>Estos términos se rigen por las leyes de los Estados Unidos Mexicanos.</p>
          </section>
        </div>
      </div>
    </main>
  );
}
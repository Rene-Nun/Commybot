export default function PrivacidadPage() {
  return (
    <main className="min-h-screen bg-white text-black antialiased">
      <div className="mx-auto max-w-2xl px-6 py-10">
        <h1 className="mb-2 font-serif text-3xl">Aviso de Privacidad</h1>
        <p className="mb-8 text-xs text-neutral-400">Última actualización: diciembre de 2026</p>

        <div className="space-y-6 text-sm leading-relaxed text-neutral-700">
          <section>
            <h2 className="mb-1 font-semibold text-black">1. Responsable</h2>
            <p>Commy, operado por Rio Bravo Labs, es el responsable del tratamiento de tus datos personales.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">2. Datos que recabamos</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Cuenta: nombre y correo electrónico (a través de Clerk).</li>
              <li>Negocio: logo, paleta, giro, tono y tipografía.</li>
              <li>Contenido: promociones, textos y banners que generas.</li>
              <li>Pago: procesado por Stripe (no almacenamos tu tarjeta).</li>
            </ul>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">3. Finalidad</h2>
            <p>Usamos tus datos para crear tu cuenta, guardar tu marca e historial, procesar tu suscripción y mejorar el servicio.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">4. Transferencias</h2>
            <p>Usamos proveedores necesarios para operar: Clerk (cuentas), Supabase (almacenamiento), Stripe (pagos), Qwen y DeepSeek (inteligencia artificial).</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">5. Derechos ARCO</h2>
            <p>Tienes derecho a Acceder, Rectificar, Cancelar u Oponerte al uso de tus datos (derechos ARCO). Escríbenos a <span className="font-medium text-black">soporte@commy.mx</span> y atenderemos tu solicitud.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">6. Seguridad</h2>
            <p>Aplicamos medidas técnicas y organizativas para proteger tus datos contra acceso no autorizado.</p>
          </section>

          <section>
            <h2 className="mb-1 font-semibold text-black">7. Cambios</h2>
            <p>Si actualizamos este aviso, lo publicaremos en esta página.</p>
          </section>
        </div>
      </div>
    </main>
  );
}
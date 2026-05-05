import { Link } from 'react-router-dom';

export default function TerminosPage() {
  return (
    <div className="min-h-screen bg-[var(--color-fondo)] text-gray-300 p-4 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <Link to="/login" className="text-[var(--color-primario)] hover:underline text-sm mb-6 inline-block">&larr; Volver</Link>

        <h1 className="text-3xl font-bold text-white mb-2">Terminos y Condiciones</h1>
        <p className="text-gray-500 text-sm mb-8">Ultima actualizacion: 10 de febrero de 2026</p>

        <div className="space-y-6 text-sm leading-relaxed">
          <section>
            <h2 className="text-lg font-semibold text-white mb-2">1. Aceptacion de los terminos</h2>
            <p>
              Al registrarte y usar BuzzerLive (&quot;la aplicacion&quot;, &quot;el servicio&quot;), aceptas
              estos terminos y condiciones en su totalidad. Si no estas de acuerdo, no uses
              el servicio.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">2. Descripcion del servicio</h2>
            <p>
              BuzzerLive es una plataforma para la gestion de partidos de basquet en tiempo
              real. Permite a organizaciones deportivas administrar torneos, equipos, jugadores
              y llevar estadisticas de partidos en vivo.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">3. Cuentas de usuario</h2>
            <ul className="list-disc list-inside mt-2 space-y-1 ml-2">
              <li>Las cuentas son creadas por el administrador de cada organizacion.</li>
              <li>Sos responsable de mantener la confidencialidad de tu contrasena.</li>
              <li>Debes notificar inmediatamente cualquier uso no autorizado de tu cuenta.</li>
              <li>No podes compartir tu cuenta con terceros.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">4. Uso aceptable</h2>
            <p>Al usar BuzzerLive, te comprometes a:</p>
            <ul className="list-disc list-inside mt-2 space-y-1 ml-2">
              <li>Proporcionar informacion veraz y actualizada.</li>
              <li>Usar el servicio unicamente para gestion deportiva legitima.</li>
              <li>No intentar acceder a datos de otras organizaciones.</li>
              <li>No realizar acciones que puedan daniar o sobrecargar el servicio.</li>
              <li>No utilizar el servicio para fines ilegales o no autorizados.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">5. Datos y contenido</h2>
            <ul className="list-disc list-inside mt-2 space-y-1 ml-2">
              <li>Los datos de partidos, estadisticas y resultados ingresados son responsabilidad de cada organizacion.</li>
              <li>Los marcadores y tablas de posiciones pueden ser publicamente visibles.</li>
              <li>Las fotos y certificados subidos deben cumplir con la legislacion vigente.</li>
              <li>Nos reservamos el derecho de eliminar contenido que viole estos terminos.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">6. Propiedad intelectual</h2>
            <p>
              El software, diseno y marca de BuzzerLive son propiedad de sus desarrolladores.
              Los datos ingresados por las organizaciones son propiedad de cada organizacion
              respectiva.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">7. Disponibilidad del servicio</h2>
            <p>
              Nos esforzamos por mantener el servicio disponible, pero no garantizamos
              disponibilidad ininterrumpida. Podemos realizar mantenimiento programado o
              de emergencia que temporalmente limite el acceso.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">8. Limitacion de responsabilidad</h2>
            <p>
              BuzzerLive se proporciona &quot;tal cual&quot;. No somos responsables por:
            </p>
            <ul className="list-disc list-inside mt-2 space-y-1 ml-2">
              <li>Errores en datos ingresados por los usuarios.</li>
              <li>Interrupciones del servicio por causas ajenas a nuestro control.</li>
              <li>Perdida de datos debido a mal uso de la plataforma.</li>
              <li>Decisiones tomadas en base a las estadisticas mostradas.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">9. Eliminacion de cuenta</h2>
            <p>
              Podes solicitar la eliminacion de tu cuenta en cualquier momento desde la
              configuracion de la aplicacion. Al eliminar tu cuenta:
            </p>
            <ul className="list-disc list-inside mt-2 space-y-1 ml-2">
              <li>Se eliminan tus datos personales de forma permanente.</li>
              <li>Las estadisticas historicas de partidos pueden conservarse de forma anonimizada.</li>
              <li>Esta accion es irreversible.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">10. Modificaciones</h2>
            <p>
              Podemos modificar estos terminos en cualquier momento. Los cambios seran
              efectivos al publicarse en la aplicacion. El uso continuado del servicio
              despues de las modificaciones implica aceptacion de los nuevos terminos.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">11. Ley aplicable</h2>
            <p>
              Estos terminos se rigen por las leyes de la Republica Argentina. Cualquier
              disputa sera sometida a la jurisdiccion de los tribunales ordinarios
              competentes.
            </p>
          </section>
        </div>

        <div className="mt-8 pt-6 border-t border-gray-700 text-center">
          <Link to="/privacidad" className="text-[var(--color-primario)] hover:underline text-sm">Ver Politica de Privacidad</Link>
        </div>
      </div>
    </div>
  );
}

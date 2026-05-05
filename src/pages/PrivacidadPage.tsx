import { Link } from 'react-router-dom';

export default function PrivacidadPage() {
  return (
    <div className="min-h-screen bg-[var(--color-fondo)] text-gray-300 p-4 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <Link to="/login" className="text-[var(--color-primario)] hover:underline text-sm mb-6 inline-block">&larr; Volver</Link>

        <h1 className="text-3xl font-bold text-white mb-2">Politica de Privacidad</h1>
        <p className="text-gray-500 text-sm mb-8">Ultima actualizacion: 10 de febrero de 2026</p>

        <div className="space-y-6 text-sm leading-relaxed">
          <section>
            <h2 className="text-lg font-semibold text-white mb-2">1. Responsable del tratamiento</h2>
            <p>
              BuzzerLive (&quot;nosotros&quot;, &quot;la aplicacion&quot;) es una plataforma de gestion de partidos
              de basquet en vivo. El responsable del tratamiento de los datos personales es el
              administrador de cada organizacion registrada en la plataforma.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">2. Datos que recopilamos</h2>
            <p>Recopilamos los siguientes datos personales cuando usas la aplicacion:</p>
            <ul className="list-disc list-inside mt-2 space-y-1 ml-2">
              <li><strong className="text-white">Datos de cuenta:</strong> nombre, apellido, email y contrasena (cifrada).</li>
              <li><strong className="text-white">Datos de jugadores:</strong> nombre, apellido, numero de camiseta, DNI, fecha de nacimiento, posicion, altura, peso, telefono, email y foto.</li>
              <li><strong className="text-white">Datos de entrenadores:</strong> nombre, apellido, DNI y datos de contacto.</li>
              <li><strong className="text-white">Datos de partidos:</strong> estadisticas de juego, acciones en tiempo real, resultados.</li>
              <li><strong className="text-white">Datos tecnicos:</strong> tipo de dispositivo y navegador (para mejorar el servicio).</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">3. Finalidad del tratamiento</h2>
            <p>Utilizamos tus datos para:</p>
            <ul className="list-disc list-inside mt-2 space-y-1 ml-2">
              <li>Gestionar tu cuenta de usuario y autenticacion.</li>
              <li>Administrar torneos, equipos y partidos de basquet.</li>
              <li>Mostrar marcadores y estadisticas en tiempo real.</li>
              <li>Generar tablas de posiciones y estadisticas de jugadores.</li>
              <li>Permitir la comunicacion entre administradores y clubes.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">4. Base legal</h2>
            <p>
              El tratamiento de datos se basa en el consentimiento del usuario al registrarse
              y aceptar los terminos y condiciones, y en el interes legitimo de gestionar
              competiciones deportivas.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">5. Proteccion de datos</h2>
            <p>Implementamos las siguientes medidas de seguridad:</p>
            <ul className="list-disc list-inside mt-2 space-y-1 ml-2">
              <li><strong className="text-white">Cifrado en transito:</strong> todas las comunicaciones usan HTTPS/TLS.</li>
              <li><strong className="text-white">Cifrado de contrasenas:</strong> las contrasenas se almacenan con hash bcrypt.</li>
              <li><strong className="text-white">Control de acceso:</strong> politicas de seguridad a nivel de fila (RLS) que aseguran que cada organizacion solo acceda a sus propios datos.</li>
              <li><strong className="text-white">Datos sensibles protegidos:</strong> DNI, certificados medicos y claves de planilla no son accesibles publicamente.</li>
              <li><strong className="text-white">Autenticacion segura:</strong> tokens JWT con expiracion automatica.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">6. Comparticion de datos</h2>
            <p>
              No vendemos ni compartimos datos personales con terceros. Los datos de partidos
              (marcadores, estadisticas) pueden ser visibles publicamente como parte de la
              funcionalidad de la plataforma. Los datos sensibles (DNI, certificados) solo son
              accesibles por usuarios autenticados de la misma organizacion.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">7. Retencion de datos</h2>
            <p>
              Conservamos tus datos mientras tu cuenta este activa. Los datos de partidos y
              estadisticas se conservan como parte del historial deportivo. Al eliminar tu
              cuenta, se eliminan tus datos personales de forma permanente.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">8. Tus derechos</h2>
            <p>Tenes derecho a:</p>
            <ul className="list-disc list-inside mt-2 space-y-1 ml-2">
              <li><strong className="text-white">Acceso:</strong> solicitar una copia de tus datos personales.</li>
              <li><strong className="text-white">Rectificacion:</strong> corregir datos inexactos desde la configuracion de tu perfil.</li>
              <li><strong className="text-white">Eliminacion:</strong> eliminar tu cuenta y datos personales desde la configuracion de la aplicacion.</li>
              <li><strong className="text-white">Portabilidad:</strong> solicitar tus datos en formato electronico.</li>
            </ul>
            <p className="mt-2">
              Para ejercer estos derechos, contacta al administrador de tu organizacion o
              usa las opciones disponibles en la configuracion de la aplicacion.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">9. Servicios de terceros</h2>
            <p>Utilizamos los siguientes servicios:</p>
            <ul className="list-disc list-inside mt-2 space-y-1 ml-2">
              <li><strong className="text-white">Supabase:</strong> almacenamiento de datos y autenticacion (servidores seguros con cifrado).</li>
              <li><strong className="text-white">Vercel:</strong> alojamiento de la aplicacion web.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">10. Cambios en esta politica</h2>
            <p>
              Podemos actualizar esta politica de privacidad periodicamente. Notificaremos
              cualquier cambio significativo a traves de la aplicacion. El uso continuado
              despues de los cambios constituye aceptacion de la politica actualizada.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white mb-2">11. Contacto</h2>
            <p>
              Para consultas sobre privacidad, contacta al administrador de tu organizacion
              a traves de los datos de contacto disponibles en la aplicacion.
            </p>
          </section>
        </div>

        <div className="mt-8 pt-6 border-t border-gray-700 text-center">
          <Link to="/terminos" className="text-[var(--color-primario)] hover:underline text-sm">Ver Terminos y Condiciones</Link>
        </div>
      </div>
    </div>
  );
}

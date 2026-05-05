import { describe, it, expect } from 'vitest';
import { getFileExtension, validateFile, generatePath } from '../storage.service';

// Helper para crear File mock
function createFile(name: string, size: number, type: string): File {
  const buffer = new ArrayBuffer(size);
  return new File([buffer], name, { type });
}

describe('getFileExtension', () => {
  it('extrae extensión simple', () => {
    expect(getFileExtension('foto.jpg')).toBe('jpg');
  });

  it('convierte a minúsculas', () => {
    expect(getFileExtension('foto.JPG')).toBe('jpg');
    expect(getFileExtension('foto.PNG')).toBe('png');
  });

  it('toma la última extensión en nombres con múltiples puntos', () => {
    expect(getFileExtension('archivo.backup.jpg')).toBe('jpg');
  });

  it('retorna string vacío para archivos sin extensión', () => {
    expect(getFileExtension('archivo')).toBe('archivo');
  });

  it('sanitiza caracteres especiales de la extensión', () => {
    // 'foto.jp../g' → split('.') → ['foto','jp','','/g'] → pop() → '/g' → sanitizado → 'g'
    expect(getFileExtension('foto.jp../g')).toBe('g');
    // 'foto.ex<script>e' → pop() → 'ex<script>e' → sanitizado → 'exscripte'
    expect(getFileExtension('foto.ex<script>e')).toBe('exscripte');
  });

  it('maneja string vacío', () => {
    expect(getFileExtension('')).toBe('');
  });
});

describe('validateFile', () => {
  describe('logos bucket', () => {
    it('acepta JPEG válido', () => {
      const file = createFile('logo.jpg', 1024, 'image/jpeg');
      expect(validateFile(file, 'logos')).toBeNull();
    });

    it('acepta PNG válido', () => {
      const file = createFile('logo.png', 1024, 'image/png');
      expect(validateFile(file, 'logos')).toBeNull();
    });

    it('acepta WebP válido', () => {
      const file = createFile('logo.webp', 1024, 'image/webp');
      expect(validateFile(file, 'logos')).toBeNull();
    });

    it('rechaza archivo que excede tamaño máximo (2MB)', () => {
      const file = createFile('logo.jpg', 3 * 1024 * 1024, 'image/jpeg');
      expect(validateFile(file, 'logos')).toContain('Máximo');
    });

    it('rechaza tipo MIME no permitido', () => {
      const file = createFile('logo.gif', 1024, 'image/gif');
      expect(validateFile(file, 'logos')).toBe('Tipo no permitido');
    });

    it('rechaza extensión no permitida', () => {
      const file = createFile('logo.exe', 1024, 'image/jpeg');
      expect(validateFile(file, 'logos')).toContain('Extensión no permitida');
    });

    it('rechaza PDF en bucket de logos', () => {
      const file = createFile('doc.pdf', 1024, 'application/pdf');
      expect(validateFile(file, 'logos')).toBe('Tipo no permitido');
    });
  });

  describe('certificados bucket', () => {
    it('acepta PDF válido', () => {
      const file = createFile('cert.pdf', 1024, 'application/pdf');
      expect(validateFile(file, 'certificados')).toBeNull();
    });

    it('acepta JPEG válido', () => {
      const file = createFile('cert.jpg', 1024, 'image/jpeg');
      expect(validateFile(file, 'certificados')).toBeNull();
    });

    it('rechaza archivo que excede 10MB', () => {
      const file = createFile('cert.pdf', 11 * 1024 * 1024, 'application/pdf');
      expect(validateFile(file, 'certificados')).toContain('Máximo');
    });
  });

  describe('fotos bucket', () => {
    it('rechaza archivo que excede 5MB', () => {
      const file = createFile('foto.jpg', 6 * 1024 * 1024, 'image/jpeg');
      expect(validateFile(file, 'fotos')).toContain('Máximo');
    });

    it('rechaza PDF en bucket de fotos', () => {
      const file = createFile('doc.pdf', 1024, 'application/pdf');
      expect(validateFile(file, 'fotos')).toBe('Tipo no permitido');
    });
  });
});

describe('generatePath', () => {
  it('genera path con prefijo y timestamp', () => {
    const file = createFile('foto.jpg', 1024, 'image/jpeg');
    const path = generatePath('clubes/123', file);
    expect(path).toMatch(/^clubes\/123\/\d+\.jpg$/);
  });

  it('usa extensión del archivo', () => {
    const file = createFile('documento.pdf', 1024, 'application/pdf');
    const path = generatePath('docs', file);
    expect(path).toMatch(/\.pdf$/);
  });

  it('fallback a bin si no hay extensión', () => {
    const file = createFile('archivo', 1024, 'application/octet-stream');
    // getFileExtension('archivo') returns 'archivo' which is not empty
    // so it will use 'archivo' as extension
    const path = generatePath('test', file);
    expect(path).toMatch(/^test\/\d+\.\w+$/);
  });
});

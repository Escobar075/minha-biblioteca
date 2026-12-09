/**
 * Serviço de otimização e upload de capas próprias (câmera ou galeria)
 * diretamente para o Supabase Storage protegido por RLS.
 */
const MAX_COVER_WIDTH = 600;
const JPEG_QUALITY = 0.82;
const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024;

export class CoverUploadService {
  /**
   * @param {{
   *   cloudRepository: import("../repositories/CloudSyncRepository.js").CloudSyncRepository
   * }} deps
   */
  constructor({ cloudRepository }) {
    this.cloudRepository = cloudRepository;
  }

  canUpload() {
    return this.cloudRepository.isUsingSupabaseAuth();
  }

  /**
   * Redimensiona/comprime a imagem no navegador e envia para o bucket `book-covers`.
   * @param {File} file
   * @param {{ bookId?: string }} [options]
   * @returns {Promise<string>} URL pública HTTPS da capa
   */
  async uploadCoverFile(file, { bookId = "book" } = {}) {
    if (!file) {
      throw new Error("Selecione ou fotografe uma imagem para enviar.");
    }
    if (!file.type || !file.type.startsWith("image/")) {
      throw new Error("O arquivo selecionado não é uma imagem válida.");
    }
    if (file.size > MAX_RAW_FILE_BYTES) {
      throw new Error("A imagem ultrapassa o limite de 10 MB.");
    }

    const supabaseRepo = this.cloudRepository.getActiveSupabaseRepository();
    if (!this.canUpload() || !supabaseRepo) {
      throw new Error(
        "Faça login na sua conta Supabase para enviar fotos de capa para a nuvem."
      );
    }

    const compressedBlob = await this.#compressImage(file);
    return supabaseRepo.uploadCoverImage(compressedBlob, {
      bookId,
      extension: "jpg",
    });
  }

  async #compressImage(file) {
    const dataUrl = await this.#readAsDataUrl(file);
    const img = await this.#loadImage(dataUrl);

    const scale = img.width > MAX_COVER_WIDTH ? MAX_COVER_WIDTH / img.width : 1;
    const targetWidth = Math.max(1, Math.round(img.width * scale));
    const targetHeight = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("Não foi possível comprimir a imagem da capa."));
          }
        },
        "image/jpeg",
        JPEG_QUALITY
      );
    });
  }

  #readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Erro ao ler a imagem selecionada."));
      reader.readAsDataURL(file);
    });
  }

  #loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Não foi possível decodificar a imagem."));
      img.src = src;
    });
  }
}

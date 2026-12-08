import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: any = null;

  constructor(private readonly config: ConfigService) {
    this.initTransporter();
  }

  private initTransporter() {
    const host = this.config.get<string>('SMTP_HOST');
    const port = Number(this.config.get<string>('SMTP_PORT') || 587);
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASS');

    if (!host || !user || !pass) {
      this.logger.warn(
        'Chưa cấu hình SMTP (SMTP_HOST/SMTP_USER/SMTP_PASS); bỏ qua gửi email.',
      );
      return;
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const nodemailer = require('nodemailer');
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
    } catch {
      this.logger.warn(
        'Chưa cài gói nodemailer; chỉ lưu thông báo trong hộp thư.',
      );
    }
  }

  /**
   * Gửi email kèm retry (tối đa 3 lần).
   * Lỗi gửi email không được làm thất bại việc lưu thông báo trong hộp thư (FR-15).
   */
  async sendMail(to: string, subject: string, text: string): Promise<boolean> {
    if (!this.transporter || !to) {
      return false;
    }

    const from =
      this.config.get<string>('SMTP_FROM') ||
      this.config.get<string>('SMTP_USER') ||
      'no-reply@qldatn.local';

    const maxRetries = 3;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await this.transporter.sendMail({ from, to, subject, text });
        return true;
      } catch (err: any) {
        this.logger.warn(
          `Gửi email tới ${to} thất bại (lần ${attempt}/${maxRetries}): ${err?.message || err}`,
        );
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 500 * attempt));
        }
      }
    }
    return false;
  }
}

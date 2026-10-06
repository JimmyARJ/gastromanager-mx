import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from '../../common/decorators/public.decorator';

@Controller('health')
export class HealthController {
  constructor(private prisma: PrismaService) {}

  @Public()
  @Get('live')
  checkLiveness() {
    return { status: 'OK' };
  }

  @Public()
  @Get('ready')
  async checkReadiness() {
    try {
      await this.prisma.$queryRaw\SELECT 1\;
      return { status: 'READY', db: 'Connected' };
    } catch (e) {
      throw new ServiceUnavailableException('Database not ready');
    }
  }
}

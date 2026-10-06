import { Controller, Post, Body, Get, Req } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterTenantDto, LoginDto, PinLoginDto } from './dto';
import { Public } from '../../common/decorators/public.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  async register(@Body() dto: RegisterTenantDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Post('login')
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @Post('pin')
  async loginWithPin(@Body() dto: PinLoginDto) {
    return this.authService.loginWithPin(dto);
  }

  @Get('me')
  async me(@Req() req: any) {
    return req.user;
  }
}

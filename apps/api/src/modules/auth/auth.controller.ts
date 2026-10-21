import { Controller, Post, Body, Get, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { RegisterTenantDto, LoginDto, PinLoginDto } from './dto';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { parseCookies } from '../../common/utils/cookie.util';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private setCookies(res: Response, tokens: { token: string; refreshToken: string }) {
    const isProd = process.env.NODE_ENV === 'production';
    res.cookie('access_token', tokens.token, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      maxAge: 15 * 60 * 1000,
    });
    res.cookie('refresh_token', tokens.refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      maxAge: 12 * 60 * 60 * 1000,
    });
  }

  @Public()
  @Post('register')
  async register(@Body() dto: RegisterTenantDto, @Res({ passthrough: true }) res: Response) {
    const data = await this.authService.register(dto);
    this.setCookies(res, data.tokens);
    return { tenant: data.tenant, user: data.user };
  }

  @Public()
  @Post('login')
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const data = await this.authService.login(dto);
    this.setCookies(res, data.tokens);
    return { user: data.user };
  }

  @Public()
  @Post('pin')
  async loginWithPin(@Body() dto: PinLoginDto, @Res({ passthrough: true }) res: Response) {
    const data = await this.authService.loginWithPin(dto);
    this.setCookies(res, data.tokens);
    return { user: data.user };
  }

  @Public()
  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const cookies = parseCookies(req.headers.cookie);
    const rt = cookies['refresh_token'];
    const data = await this.authService.refresh(rt);
    this.setCookies(res, data.tokens);
    return { message: 'Refreshed' };
  }

  @Public()
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const cookies = parseCookies(req.headers.cookie);
    const rt = cookies['refresh_token'];
    await this.authService.logout(rt);
    res.clearCookie('access_token');
    res.clearCookie('refresh_token');
    return { message: 'Logged out' };
  }

  @RequirePermissions('ordenes:ver')
  @Get('me')
  async me(@Req() req: AuthenticatedRequest) {
    const profile = await this.authService.getProfile(req.user.sub, req.user.tenantId);
    return profile ?? req.user;
  }
}

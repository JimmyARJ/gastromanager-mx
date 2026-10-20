import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CatalogoService } from './catalogo.service';
import { CreateCategoriaDto, CreateProductoDto, CreateModificadorGrupoDto } from './dto';
import { AuthGuard } from '../auth/auth.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';

@UseGuards(AuthGuard)
@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly catalogoService: CatalogoService) {}

  @RequirePermissions('catalogo:editar')
  @Post('categorias')
  createCategoria(@Body() createCategoriaDto: CreateCategoriaDto) {
    return this.catalogoService.createCategoria(createCategoriaDto);
  }

  @RequirePermissions('catalogo:ver')
  @Get('categorias')
  findAllCategorias() {
    return this.catalogoService.findAllCategorias();
  }

  @RequirePermissions('catalogo:editar')
  @Patch('categorias/:id')
  updateCategoria(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateCategoriaDto: CreateCategoriaDto,
  ) {
    return this.catalogoService.updateCategoria(id, updateCategoriaDto);
  }

  @RequirePermissions('catalogo:editar')
  @Delete('categorias/:id')
  deleteCategoria(@Param('id', ParseIntPipe) id: number) {
    return this.catalogoService.deleteCategoria(id);
  }

  @RequirePermissions('catalogo:editar')
  @Post('productos')
  createProducto(@Body() createProductoDto: CreateProductoDto) {
    return this.catalogoService.createProducto(createProductoDto);
  }

  @RequirePermissions('catalogo:ver')
  @Get('productos')
  findAllProductos(@Query('categoriaId') categoriaId?: string) {
    const id = categoriaId ? parseInt(categoriaId, 10) : undefined;
    return this.catalogoService.findAllProductos(id);
  }

  @RequirePermissions('catalogo:editar')
  @Patch('productos/:id')
  updateProducto(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateProductoDto: Partial<CreateProductoDto>,
  ) {
    return this.catalogoService.updateProducto(id, updateProductoDto);
  }

  @RequirePermissions('catalogo:editar')
  @Patch('productos/:id/toggle')
  toggleDisponible(@Param('id', ParseIntPipe) id: number) {
    return this.catalogoService.toggleDisponible(id);
  }

  @RequirePermissions('catalogo:editar')
  @Post('modificadores')
  createModificadorGrupo(@Body() createModificadorGrupoDto: CreateModificadorGrupoDto) {
    return this.catalogoService.createModificadorGrupo(createModificadorGrupoDto);
  }

  @RequirePermissions('catalogo:ver')
  @Get('modificadores')
  findAllModificadorGrupos() {
    return this.catalogoService.findAllModificadorGrupos();
  }
}

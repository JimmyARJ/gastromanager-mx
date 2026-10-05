import { Controller, Get, Post, Body, Patch, Param, Delete, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { CatalogoService } from './catalogo.service';
import { CreateCategoriaDto, CreateProductoDto, CreateModificadorGrupoDto } from './dto';
import { AuthGuard } from '../auth/auth.guard';

// Protegemos todas las rutas de este controlador con AuthGuard
@UseGuards(AuthGuard)
@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly catalogoService: CatalogoService) {}

  // --- CATEGORÍAS ---

  // Endpoint para crear una categoría (ej. Bebidas, Postres)
  @Post('categorias')
  createCategoria(@Body() createCategoriaDto: CreateCategoriaDto) {
    return this.catalogoService.createCategoria(createCategoriaDto);
  }

  // Endpoint para listar todas las categorías del restaurante
  @Get('categorias')
  findAllCategorias() {
    return this.catalogoService.findAllCategorias();
  }

  @Patch('categorias/:id')
  updateCategoria(@Param('id', ParseIntPipe) id: number, @Body() updateCategoriaDto: CreateCategoriaDto) {
    return this.catalogoService.updateCategoria(id, updateCategoriaDto);
  }

  @Delete('categorias/:id')
  deleteCategoria(@Param('id', ParseIntPipe) id: number) {
    return this.catalogoService.deleteCategoria(id);
  }

  // --- PRODUCTOS ---

  // Endpoint para crear un producto en el menú
  @Post('productos')
  createProducto(@Body() createProductoDto: CreateProductoDto) {
    return this.catalogoService.createProducto(createProductoDto);
  }

  // Endpoint para listar productos. Puede recibir categoriaId como query para filtrar.
  @Get('productos')
  findAllProductos(@Query('categoriaId') categoriaId?: string) {
    const id = categoriaId ? parseInt(categoriaId, 10) : undefined;
    return this.catalogoService.findAllProductos(id);
  }

  @Patch('productos/:id')
  updateProducto(@Param('id', ParseIntPipe) id: number, @Body() updateProductoDto: Partial<CreateProductoDto>) {
    return this.catalogoService.updateProducto(id, updateProductoDto);
  }

  // Endpoint rápido para activar/desactivar un producto (ej. cuando se acaba el stock)
  @Patch('productos/:id/toggle')
  toggleDisponible(@Param('id', ParseIntPipe) id: number) {
    return this.catalogoService.toggleDisponible(id);
  }

  // --- MODIFICADORES ---

  // Endpoint para crear un grupo de modificadores con sus opciones
  @Post('modificadores')
  createModificadorGrupo(@Body() createModificadorGrupoDto: CreateModificadorGrupoDto) {
    return this.catalogoService.createModificadorGrupo(createModificadorGrupoDto);
  }

  // Endpoint para listar todos los modificadores disponibles
  @Get('modificadores')
  findAllModificadorGrupos() {
    return this.catalogoService.findAllModificadorGrupos();
  }
}

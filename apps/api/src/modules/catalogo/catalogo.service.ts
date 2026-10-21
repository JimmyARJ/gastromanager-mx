import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCategoriaDto, CreateProductoDto, CreateModificadorGrupoDto } from './dto';

@Injectable()
export class CatalogoService {
  constructor(private readonly prisma: PrismaService) {}

  async createCategoria(dto: CreateCategoriaDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.categoria.create({
        data: {
          tenantId,
          nombre: dto.nombre,
          orden: dto.orden ?? 0,
          color: dto.color,
          impresoraId: dto.impresoraId,
        },
      });
    });
  }

  async findAllCategorias() {
    return this.prisma.withTenant(async (tx) => {
      return tx.categoria.findMany({
        where: { activa: true, deletedAt: null },
        orderBy: { orden: 'asc' },
        include: { _count: { select: { productos: true } } },
      });
    });
  }

  async updateCategoria(id: number, dto: Partial<CreateCategoriaDto>) {
    return this.prisma.withTenant(async (tx) => {
      return tx.categoria.update({
        where: { id },
        data: dto,
      });
    });
  }

  async deleteCategoria(id: number) {
    return this.prisma.withTenant(async (tx) => {
      return tx.categoria.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
    });
  }

  async createProducto(dto: CreateProductoDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const producto = await tx.producto.create({
        data: {
          tenantId,
          nombre: dto.nombre,
          descripcion: dto.descripcion,
          precio: dto.precio,
          categoriaId: dto.categoriaId,
          disponible: dto.disponible ?? true,
        },
      });

      if (dto.modificadorGrupoIds?.length) {
        await tx.productoModificador.createMany({
          data: dto.modificadorGrupoIds.map((grupoId) => ({
            productoId: producto.id,
            grupoId,
          })),
        });
      }

      return tx.producto.findUnique({
        where: { id: producto.id },
        include: { categoria: true, modificadores: { include: { grupo: true } } },
      });
    });
  }

  async findAllProductos(categoriaId?: number) {
    return this.prisma.withTenant(async (tx) => {
      const prods = await tx.producto.findMany({
        where: {
          disponible: true,
          deletedAt: null,
          ...(categoriaId ? { categoriaId } : {}),
        },
        include: {
          categoria: true,
          modificadores: {
            include: {
              grupo: { include: { opciones: { where: { activa: true } } } },
            },
          },
          recetas: {
            include: {
              insumo: true,
            },
          },
        },
        orderBy: [{ categoria: { orden: 'asc' } }, { orden: 'asc' }],
      });

      return prods.map((p) => {
        let stockEstimado: number | null = null;
        if (p.recetas && p.recetas.length > 0) {
          const porciones = p.recetas.map((r) => {
            const stockInsumo = Number(r.insumo.stockActual);
            const req = Number(r.cantidadRequerida);
            if (req <= 0) return 9999;
            return Math.floor(stockInsumo / req);
          });
          stockEstimado = Math.max(0, Math.min(...porciones));
        }

        let stockStatus: 'disponible' | 'pocas_piezas' | 'agotado' = 'disponible';
        if (!p.disponible || (stockEstimado !== null && stockEstimado <= 0)) {
          stockStatus = 'agotado';
        } else if (stockEstimado !== null && stockEstimado <= 10) {
          stockStatus = 'pocas_piezas';
        }

        return {
          ...p,
          stockEstimado,
          stockStatus,
        };
      });
    });
  }

  async updateProducto(id: number, dto: Partial<CreateProductoDto>) {
    return this.prisma.withTenant(async (tx) => {
      const { modificadorGrupoIds: _ignored, ...data } = dto;
      return tx.producto.update({ where: { id }, data });
    });
  }

  async toggleDisponible(id: number) {
    return this.prisma.withTenant(async (tx) => {
      const producto = await tx.producto.findUnique({ where: { id } });
      if (!producto) throw new NotFoundException('PRODUCTO_NO_ENCONTRADO');
      return tx.producto.update({
        where: { id },
        data: { disponible: !producto.disponible },
      });
    });
  }

  async createModificadorGrupo(dto: CreateModificadorGrupoDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.modificadorGrupo.create({
        data: {
          tenantId,
          nombre: dto.nombre,
          seleccionMin: dto.seleccionMin ?? 0,
          seleccionMax: dto.seleccionMax ?? 1,
          opciones: {
            create: dto.opciones.map((op, i) => ({
              nombre: op.nombre,
              precioExtra: op.precioExtra ?? 0,
              orden: i,
            })),
          },
        },
        include: { opciones: true },
      });
    });
  }

  async findAllModificadorGrupos() {
    return this.prisma.withTenant(async (tx) => {
      return tx.modificadorGrupo.findMany({
        include: { opciones: { where: { activa: true }, orderBy: { orden: 'asc' } } },
      });
    });
  }
}

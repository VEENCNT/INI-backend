import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';

import { User } from './entities/user.entity.js';
import { BiochemicalIndicator } from './entities/biochemical-indicator.entity.js';
import { Like } from './entities/like.entity.js';

import {
  formatBiochemicalIndicatorResponse,
  PaginatedBiochemicalIndicatorResponseDto,
} from './dto/biochemical-indicator-response.dto.js';

/** Размер страницы по умолчанию для GET /api/biochemical-indicators */
export const DEFAULT_PAGE_SIZE = 20;
/** Жёсткое ограничение количества карточек на странице (защита бэкенда) */
export const MAX_PAGE_SIZE = 100;
/** Жёсткое ограничение номера страницы (защита от абсурдного OFFSET) */
export const MAX_PAGE = 1_000_000;

@Injectable()
export class BiochemicalIndicatorService {
  constructor(
    @InjectRepository(BiochemicalIndicator)
    private readonly indicatorRepository: Repository<BiochemicalIndicator>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Like)
    private readonly likeRepository: Repository<Like>,
  ) {}

  /**
   * Список опубликованных показателей с фильтрацией и пагинацией.
   * Возвращает не только срез данных, но и общее количество записей,
   * чтобы фронтенд мог построить компонент пагинации.
   */
  async getBiochemicalIndicatorsList(
    userId: number | null,
    indicatorConcentration?: string,
    page: number = 1,
    limit: number = DEFAULT_PAGE_SIZE,
  ): Promise<PaginatedBiochemicalIndicatorResponseDto> {
    const safePage = Number.isFinite(page)
      ? Math.min(MAX_PAGE, Math.max(1, Math.trunc(page)))
      : 1;
    const safeLimit = Number.isFinite(limit)
      ? Math.min(MAX_PAGE_SIZE, Math.max(1, Math.trunc(limit)))
      : DEFAULT_PAGE_SIZE;

    const searchedConcentration = indicatorConcentration
      ? parseFloat(indicatorConcentration)
      : undefined;

    const isConcentrationValid =
      searchedConcentration !== undefined && !isNaN(searchedConcentration);

    const where = {
      status: 'FORMED',
      ...(isConcentrationValid && {
        lowerReferenceLimit: LessThanOrEqual(searchedConcentration),
        upperReferenceLimit: MoreThanOrEqual(searchedConcentration),
      }),
    };

    const [indicators, total] = await this.indicatorRepository.findAndCount({
      where,
      relations: { likes: true },
      order: { indicatorId: 'DESC' },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    });

    return {
      data: indicators.map((item) =>
        formatBiochemicalIndicatorResponse(item, userId),
      ),
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit),
    };
  }

  async findBiochemicalIndicatorDraft(userId: number) {
    const draft = await this.indicatorRepository.findOne({
      where: { creatorId: userId, status: 'CREATED' },
      relations: { likes: true },
    });

    return formatBiochemicalIndicatorResponse(draft, userId);
  }

  async createBiochemicalIndicatorDraft(
    userId: number,
    title: string,
    imageUrl: string,
    videoUrl: string,
  ) {
    let indicatorDraft = await this.indicatorRepository.findOne({
      where: { creatorId: userId, status: 'CREATED' },
    });

    if (indicatorDraft) {
      indicatorDraft.title = title ?? indicatorDraft.title;
      indicatorDraft.imageUrl = imageUrl ?? indicatorDraft.imageUrl;
      indicatorDraft.videoUrl = videoUrl ?? indicatorDraft.videoUrl;
    } else {
      indicatorDraft = this.indicatorRepository.create({
        title: title || '',
        description: '',
        imageUrl: imageUrl || '',
        videoUrl: videoUrl || '',
        lowerReferenceLimit: 0,
        upperReferenceLimit: 0,
        creatorId: userId,
        status: 'CREATED',
      });
    }

    const savedIndicatorDraft =
      await this.indicatorRepository.save(indicatorDraft);
    return formatBiochemicalIndicatorResponse(savedIndicatorDraft, userId);
  }

  async publishBiochemicalIndicator(
    userId: number,
    description: string,
    lowerReferenceLimit: number,
    upperReferenceLimit: number,
  ) {
    const indicatorDraft = await this.indicatorRepository.findOne({
      where: { creatorId: userId, status: 'CREATED' },
    });

    if (!indicatorDraft) {
      throw new NotFoundException();
    }

    indicatorDraft.description = description ?? indicatorDraft.description;
    indicatorDraft.lowerReferenceLimit =
      lowerReferenceLimit ?? indicatorDraft.lowerReferenceLimit;
    indicatorDraft.upperReferenceLimit =
      upperReferenceLimit ?? indicatorDraft.upperReferenceLimit;

    indicatorDraft.status = 'FORMED';
    indicatorDraft.formedAt = new Date();

    const savedIndicatorDraft =
      await this.indicatorRepository.save(indicatorDraft);
    return formatBiochemicalIndicatorResponse(savedIndicatorDraft, userId);
  }

  async deleteBiochemicalIndicator(userId: number, indicatorId: number) {
    const indicator = await this.indicatorRepository.findOne({
      where: { indicatorId },
      relations: { likes: true },
    });

    if (!indicator || indicator.status === 'DELETED') {
      throw new NotFoundException();
    }

    if (indicator.creatorId !== userId) {
      throw new ForbiddenException();
    }

    indicator.status = 'DELETED';

    const savedIndicator = await this.indicatorRepository.save(indicator);
    return formatBiochemicalIndicatorResponse(savedIndicator, userId);
  }

  async likeBiochemicalIndicator(
    userId: number,
    indicatorId: number,
    isLike: number,
  ) {
    const indicator = await this.indicatorRepository.findOne({
      where: { indicatorId, status: 'FORMED' },
      relations: { likes: true },
    });

    if (!indicator) {
      throw new NotFoundException();
    }

    const existingLike = await this.likeRepository.findOne({
      where: { userId, indicatorId },
    });

    if (isLike === 1) {
      if (!existingLike) {
        const newLike = this.likeRepository.create({ userId, indicatorId });
        await this.likeRepository.save(newLike);
      }
    } else {
      if (existingLike) {
        await this.likeRepository.remove(existingLike);
      }
    }

    const updatedIndicator = await this.indicatorRepository.findOne({
      where: { indicatorId },
      relations: { likes: true },
    });

    return formatBiochemicalIndicatorResponse(updatedIndicator, userId);
  }
}

import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateDocumentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;
}

/** Content is edited through the real-time channel (Yjs), never via REST, so only the title is patchable. */
export class UpdateDocumentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;
}

export class CreateVersionDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  label?: string;
}

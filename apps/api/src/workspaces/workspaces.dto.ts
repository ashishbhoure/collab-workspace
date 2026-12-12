import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateWorkspaceDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;
}

export class AddMemberDto {
  @IsEmail()
  email!: string;

  // 'owner' is intentionally not assignable: one owner per workspace.
  @IsIn(['editor', 'viewer'])
  role!: 'editor' | 'viewer';
}

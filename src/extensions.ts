import type { EntityId, EntityInstance, ExecutionContext, Expression, Resource, Scalar, Stat, Task } from './model.js';

export interface ExtensionCall {
  readonly name: string;
  readonly arguments?: Readonly<Record<string, Expression>>;
}

export interface ExtensionRead {
  readonly context: ExecutionContext;
  readonly entities: () => readonly EntityInstance[];
  readonly stat: (id: EntityId, stat: Stat) => number;
  readonly resource: (id: EntityId, resource: Resource) => number;
}

export type ExtensionHandler<T> = (args: Readonly<Record<string, Scalar>>, view: ExtensionRead) => T;

export interface RuntimeExtensions {
  readonly tasks?: Readonly<Record<string, ExtensionHandler<readonly Task[]>>>;
  readonly targets?: Readonly<Record<string, ExtensionHandler<readonly EntityId[]>>>;
  readonly expressions?: Readonly<Record<string, ExtensionHandler<Scalar>>>;
  readonly predicates?: Readonly<Record<string, ExtensionHandler<boolean>>>;
}

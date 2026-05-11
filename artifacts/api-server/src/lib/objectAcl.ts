/**
 * Object-level ACL (Access Control List) layer for Google Cloud Storage files.
 *
 * Each stored object may carry a JSON-encoded `ObjectAclPolicy` in its GCS
 * custom metadata under the key `custom:aclPolicy`. The policy records:
 *   - `owner`      — the Clerk userId who uploaded the object; always has full
 *                    read+write access regardless of other rules.
 *   - `visibility` — "public" (anyone may read) or "private" (check ACL rules).
 *   - `aclRules`   — optional list of group-based rules for sharing with other
 *                    authenticated users.
 *
 * `canAccessObject` is the single entry point for authorization checks. It
 * evaluates rules in order: public → no auth needed for reads; owner → always
 * allowed; ACL rules → iterate group membership.
 *
 * `ObjectAccessGroupType` is an empty enum by design — it acts as an
 * extension point. Add new values and corresponding `BaseObjectAccessGroup`
 * subclasses in `createObjectAccessGroup` as sharing requirements grow
 * (e.g. USER_LIST, EMAIL_DOMAIN, GROUP_MEMBER).
 */

import { File } from "@google-cloud/storage";

const ACL_POLICY_METADATA_KEY = "custom:aclPolicy";

/**
 * Identifies a category of users that can be granted shared access.
 * Currently empty; extend with concrete cases as needed (see module doc).
 *
 * Examples:
 * - USER_LIST: the users from a list stored in the database;
 * - EMAIL_DOMAIN: the users whose email is in a specific domain;
 * - GROUP_MEMBER: the users who are members of a specific group;
 * - SUBSCRIBER: the users who are subscribers of a specific service / content
 *   creator.
 */
export enum ObjectAccessGroupType {}

export interface ObjectAccessGroup {
  type: ObjectAccessGroupType;
  /**
   * The logic ID that identifies qualified group members. Format depends on the
   * ObjectAccessGroupType — e.g. a user-list DB id, an email domain, a group id.
   */
  id: string;
}

export enum ObjectPermission {
  READ = "read",
  WRITE = "write",
}

export interface ObjectAclRule {
  group: ObjectAccessGroup;
  permission: ObjectPermission;
}

/** Stored as object custom metadata under "custom:aclPolicy" (JSON string). */
export interface ObjectAclPolicy {
  /** Clerk userId of the uploader; always has full access. */
  owner: string;
  visibility: "public" | "private";
  aclRules?: Array<ObjectAclRule>;
}

/**
 * Returns true when `granted` covers `requested`.
 * WRITE permission implies READ (a writer can always read their own objects).
 */
function isPermissionAllowed(requested: ObjectPermission, granted: ObjectPermission): boolean {
  if (requested === ObjectPermission.READ) {
    return [ObjectPermission.READ, ObjectPermission.WRITE].includes(granted);
  }
  return granted === ObjectPermission.WRITE;
}

abstract class BaseObjectAccessGroup implements ObjectAccessGroup {
  constructor(
    public readonly type: ObjectAccessGroupType,
    public readonly id: string,
  ) {}

  public abstract hasMember(userId: string): Promise<boolean>;
}

/**
 * Factory that instantiates the correct group implementation for a given
 * `ObjectAccessGroup`. Add a `case` for each new `ObjectAccessGroupType`
 * value when extending the enum.
 */
function createObjectAccessGroup(group: ObjectAccessGroup): BaseObjectAccessGroup {
  switch (group.type) {
    // Implement per access group type, e.g.:
    // case ObjectAccessGroupType.USER_LIST:
    //   return new UserListAccessGroup(group.id);
    default:
      throw new Error(`Unknown access group type: ${group.type}`);
  }
}

/**
 * Writes `aclPolicy` to `objectFile`'s GCS custom metadata.
 * Throws if the object does not exist — callers must upload the file before
 * setting its policy.
 */
export async function setObjectAclPolicy(
  objectFile: File,
  aclPolicy: ObjectAclPolicy,
): Promise<void> {
  const [exists] = await objectFile.exists();
  if (!exists) {
    throw new Error(`Object not found: ${objectFile.name}`);
  }

  await objectFile.setMetadata({
    metadata: {
      [ACL_POLICY_METADATA_KEY]: JSON.stringify(aclPolicy),
    },
  });
}

/**
 * Reads and parses the ACL policy from `objectFile`'s GCS custom metadata.
 * Returns null if no policy has been set (e.g. objects uploaded directly to
 * GCS before this ACL layer existed).
 */
export async function getObjectAclPolicy(objectFile: File): Promise<ObjectAclPolicy | null> {
  const [metadata] = await objectFile.getMetadata();
  const aclPolicy = metadata?.metadata?.[ACL_POLICY_METADATA_KEY];
  if (!aclPolicy) {
    return null;
  }
  return JSON.parse(aclPolicy as string);
}

/**
 * Authorisation gate for any object access.
 *
 * Evaluation order (short-circuits on the first match):
 *   1. No ACL policy on the object → deny (objects without policies are
 *      treated as inaccessible until explicitly configured).
 *   2. visibility = "public" AND READ requested → allow.
 *   3. No authenticated userId provided → deny (cannot evaluate owner/group rules).
 *   4. userId === policy.owner → allow (owners always have full access).
 *   5. Iterate aclRules: if any group has `userId` as a member AND the rule's
 *      permission covers `requestedPermission` → allow.
 *   6. No matching rule → deny.
 */
export async function canAccessObject({
  userId,
  objectFile,
  requestedPermission,
}: {
  userId?: string;
  objectFile: File;
  requestedPermission: ObjectPermission;
}): Promise<boolean> {
  const aclPolicy = await getObjectAclPolicy(objectFile);
  if (!aclPolicy) {
    return false;
  }

  if (aclPolicy.visibility === "public" && requestedPermission === ObjectPermission.READ) {
    return true;
  }

  if (!userId) {
    return false;
  }

  if (aclPolicy.owner === userId) {
    return true;
  }

  for (const rule of aclPolicy.aclRules || []) {
    const accessGroup = createObjectAccessGroup(rule.group);
    if (
      (await accessGroup.hasMember(userId)) &&
      isPermissionAllowed(requestedPermission, rule.permission)
    ) {
      return true;
    }
  }

  return false;
}

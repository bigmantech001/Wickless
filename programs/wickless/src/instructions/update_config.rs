use anchor_lang::prelude::*;

use crate::constants::CONFIG_SEED;
use crate::errors::WicklessError;
use crate::state::{ConfigUpdated, ProtocolConfig};

#[derive(Accounts)]
pub struct SetPaused<'info> {
    pub admin: Signer<'info>,

    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ WicklessError::Unauthorized)]
    pub config: Account<'info, ProtocolConfig>,
}

pub fn set_paused(ctx: Context<SetPaused>, paused: bool) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.paused = paused;
    emit!(ConfigUpdated { admin: config.admin, paused });
    Ok(())
}

/// Hands the admin role to `new_admin`. Both keys sign, so a typo cannot lock the protocol.
#[derive(Accounts)]
pub struct SetAdmin<'info> {
    pub admin: Signer<'info>,
    pub new_admin: Signer<'info>,

    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ WicklessError::Unauthorized)]
    pub config: Account<'info, ProtocolConfig>,
}

pub fn set_admin(ctx: Context<SetAdmin>) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.admin = ctx.accounts.new_admin.key();
    emit!(ConfigUpdated { admin: config.admin, paused: config.paused });
    Ok(())
}

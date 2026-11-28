"""Backward-compatible Streamlit entry point for the Manager dashboard."""
from pathlib import Path
import runpy
import streamlit as st

runpy.run_path(str(Path(__file__).with_name("app_manager.py")))
st.stop()
